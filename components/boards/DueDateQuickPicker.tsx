'use client';

import React, { useState, useEffect, useRef } from 'react';

export default function DueDateQuickPicker({
  dueDate,
  onSave,
  onClose,
}: {
  dueDate: string | null;
  onSave: (dueDate: string | null) => Promise<void>;
  onClose: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;

    input.focus();
    requestAnimationFrame(() => {
      try {
        input.showPicker?.();
      } catch {
        // Safari and Chromium can reject showPicker when the call no longer has a user gesture.
      }
    });
  }, []);

  const handleChange = async (value: string) => {
    setSaving(true);
    try {
      await onSave(value || null);
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setSaving(true);
    try {
      await onSave(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="kb-card-due-picker" onClick={e => e.stopPropagation()}>
      <div className="kb-card-due-picker-label">Due date</div>
      <div className="kb-card-due-picker-row">
        <input
          ref={inputRef}
          className="kb-card-due-picker-input"
          type="date"
          defaultValue={dueDate || ''}
          onChange={e => void handleChange(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Escape') {
              e.preventDefault();
              onClose();
            }
          }}
          disabled={saving}
        />
        {dueDate && (
          <button
            className="kb-btn kb-btn-ghost kb-btn-sm"
            type="button"
            onClick={e => void handleClear(e)}
            disabled={saving}
          >
            Clear
          </button>
        )}
      </div>
    </div>
  );
}
