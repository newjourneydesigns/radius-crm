'use client';

import { useState, useEffect } from 'react';
import Modal from '../ui/Modal';
import LeaderCombobox from '../ui/LeaderCombobox';
import MultiLeaderPicker from '../ui/MultiLeaderPicker';
import LeaderGroupAdder from '../ui/LeaderGroupAdder';
import type { GroupFilterLeader } from '../../lib/leaderGroupFilter';
import { useToast } from '../ui/ToastProvider';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { getTodayDateString } from '../../lib/dateUtils';
import { logConnections, LogConnectionsError } from '../../lib/logConnections';
import { clearTodayCache } from '../../hooks/useTodayData';

type Leader = GroupFilterLeader;
interface ConnectionType { id: number; name: string; active: boolean; }

const DEFAULT_CONNECTION_TYPES: ConnectionType[] = [
  { id: 1, name: 'In-Person', active: true },
  { id: 2, name: 'Phone Call', active: true },
  { id: 3, name: 'Text', active: true },
  { id: 4, name: 'Email', active: true },
  { id: 5, name: 'One-on-One', active: true },
  { id: 6, name: 'Circle Visit', active: true },
  { id: 7, name: 'Circle Leader Equipping', active: true },
  { id: 9, name: 'Event Summary Follow-up', active: true },
  { id: 8, name: 'Other', active: true },
];

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSaved?: () => void;
}

export default function QuickConnectionModal({ isOpen, onClose, onSaved }: Props) {
  const { user, isAdmin } = useAuth();
  const toast = useToast();
  // Logging for several leaders at once is an admin tool; viewers keep the
  // single-leader picker.
  const canPickMany = isAdmin();
  const [leaders, setLeaders] = useState<Leader[]>([]);
  const [connectionTypes, setConnectionTypes] = useState<ConnectionType[]>(DEFAULT_CONNECTION_TYPES);
  const [selectedLeaderIds, setSelectedLeaderIds] = useState<number[]>([]);
  const [date, setDate] = useState('');
  const [connectionTypeId, setConnectionTypeId] = useState('');
  const [note, setNote] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setDate(getTodayDateString());
    setSelectedLeaderIds([]);
    setConnectionTypeId('');
    setNote('');
    setError('');
    loadData();
  }, [isOpen]);

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [leadersRes, typesRes] = await Promise.all([
        supabase.from('circle_leaders').select('id, name, campus, acpd, status, circle_type, day').order('name'),
        supabase.from('connection_types').select('*').eq('active', true).order('name'),
      ]);
      if (leadersRes.data) setLeaders(leadersRes.data);
      if (typesRes.data && !typesRes.error) setConnectionTypes(typesRes.data);
    } catch {
      // leaders stay empty, connection types keep defaults
    } finally {
      setIsLoading(false);
    }
  };

  const handleSave = async () => {
    if (selectedLeaderIds.length === 0 || !date || !connectionTypeId) {
      setError('Please fill in all required fields.');
      return;
    }
    setIsSaving(true);
    setError('');
    try {
      const typeId = parseInt(connectionTypeId);
      const { count } = await logConnections(supabase, {
        leaderIds: selectedLeaderIds,
        date,
        connectionTypeId: typeId,
        connectionTypeName: connectionTypes.find(t => t.id === typeId)?.name || 'Unknown',
        note,
        userId: user?.id || null,
      });

      clearTodayCache();
      // Notify any subscribed page (Connection Tracker, Today) to reload
      window.dispatchEvent(new CustomEvent('radius:connection-saved'));
      if (count > 1) toast(`Connection logged for ${count} leaders`, 'success');
      onSaved?.();
      onClose();
    } catch (err) {
      setError(err instanceof LogConnectionsError ? err.message : 'Failed to save connection. Please try again.');
      // Rows already exist: refresh views so they show what was saved.
      if (err instanceof LogConnectionsError && err.connectionsSaved) {
        clearTodayCache();
        window.dispatchEvent(new CustomEvent('radius:connection-saved'));
      }
    } finally {
      setIsSaving(false);
    }
  };

  const count = selectedLeaderIds.length;
  const saveLabel = count > 1 ? `Save for ${count} Leaders` : 'Save Connection';

  const inputClass = "w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500 dark:bg-gray-700 dark:text-white text-sm";

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Log a Connection" size="md">
      <div className="space-y-4">
        {error && (
          <div className="bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 p-3 rounded-md text-sm">
            {error}
          </div>
        )}

        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            {canPickMany ? 'Circle Leaders' : 'Circle Leader'} <span className="text-red-500">*</span>
          </label>
          {canPickMany ? (
            <>
              <MultiLeaderPicker
                leaders={leaders}
                value={selectedLeaderIds}
                onChange={setSelectedLeaderIds}
                disabled={isSaving}
                isLoading={isLoading}
              />
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                Add one leader, or several to log the same connection for each.
              </p>
              {!isLoading && (
                <LeaderGroupAdder
                  leaders={leaders}
                  selectedIds={selectedLeaderIds}
                  onAdd={ids => setSelectedLeaderIds(prev => [...prev, ...ids])}
                  disabled={isSaving}
                />
              )}
            </>
          ) : (
            <LeaderCombobox
              leaders={leaders}
              value={selectedLeaderIds[0] ? String(selectedLeaderIds[0]) : ''}
              onChange={id => setSelectedLeaderIds(id ? [parseInt(id)] : [])}
              disabled={isSaving}
              isLoading={isLoading}
            />
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            Date <span className="text-red-500">*</span>
          </label>
          <input
            type="date"
            value={date}
            onChange={e => setDate(e.target.value)}
            className={inputClass}
            disabled={isSaving}
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            Connection Type <span className="text-red-500">*</span>
          </label>
          <select
            value={connectionTypeId}
            onChange={e => setConnectionTypeId(e.target.value)}
            className={inputClass}
            disabled={isSaving}
          >
            <option value="">Select connection type...</option>
            {connectionTypes.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            Note <span className="text-gray-400 font-normal">(optional)</span>
          </label>
          <textarea
            rows={2}
            value={note}
            onChange={e => setNote(e.target.value)}
            placeholder="Any additional details..."
            className={`${inputClass} resize-none`}
            disabled={isSaving}
          />
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="btn-ghost px-4 py-2 rounded-lg text-sm"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={isSaving || count === 0 || !date || !connectionTypeId}
            className="btn-primary px-4 py-2 rounded-lg text-sm"
          >
            {isSaving ? 'Saving...' : saveLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
