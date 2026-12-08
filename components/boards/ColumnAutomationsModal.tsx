'use client';

import { useState, useEffect } from 'react';
import { type BoardColumn, type BoardLabel, type ChecklistTemplate, type ColumnAutomationAction, supabase } from '../../lib/supabase';
import { Plus, Trash2, CheckSquare, X, SlidersHorizontal } from '../icons/BoardIcons';

/* ═══════════════════════════════════════════════════════════
   ColumnAutomationsModal
   ═══════════════════════════════════════════════════════════ */
export default function ColumnAutomationsModal({
  column,
  columns,
  labels,
  checklistTemplates,
  onSave,
  onClose,
}: {
  column: BoardColumn;
  columns: BoardColumn[];
  labels: BoardLabel[];
  checklistTemplates: ChecklistTemplate[];
  onSave: (automations: ColumnAutomationAction[]) => Promise<void>;
  onClose: () => void;
}) {
  const [actions, setActions] = useState<ColumnAutomationAction[]>(column.automations ?? []);
  const [newType, setNewType] = useState<ColumnAutomationAction['type']>('set_priority');
  const [newValue, setNewValue] = useState<string>('high');   // primary value (or label id for move_on_label)
  const [newColId, setNewColId] = useState<string>('');       // destination list for move_on_label
  const [saving, setSaving] = useState(false);
  const [savedTick, setSavedTick] = useState(false);
  const [users, setUsers] = useState<{ id: string; name: string; email: string }[]>([]);

  useEffect(() => {
    supabase.from('users').select('id, name, email').order('name').then(({ data }) => {
      if (data) setUsers(data as { id: string; name: string; email: string }[]);
    });
  }, []);

  // Reset the value inputs to a sensible default when the action type changes
  useEffect(() => {
    setNewColId('');
    if (newType === 'set_complete') setNewValue('true');
    else if (newType === 'set_priority') setNewValue('high');
    else if (newType === 'set_assignee') setNewValue(users[0]?.id ?? '');
    else if (newType === 'set_due_date_offset') setNewValue('1');
    else setNewValue('');
  }, [newType]); // eslint-disable-line react-hooks/exhaustive-deps

  // Each automation reads as a sentence: [trigger] · [action].
  const describeTrigger = (action: ColumnAutomationAction): string => {
    switch (action.type) {
      case 'move_completed':   return 'When completed';
      case 'move_on_due_date': return 'When a due date is set';
      case 'move_on_assigned': return 'When assigned';
      case 'move_on_focus':    return 'When focused';
      case 'move_on_label': {
        const name = labels.find(l => l.id === action.value.label_id)?.name ?? 'a label';
        return `When "${name}" is added`;
      }
      default: return 'When a card arrives';
    }
  };

  const listName = (id: string) => columns.find(c => c.id === id)?.title ?? 'another list';

  const describeAction = (action: ColumnAutomationAction): string => {
    switch (action.type) {
      case 'set_complete':  return action.value ? 'Mark complete' : 'Mark incomplete';
      case 'set_priority':  return action.value ? `Set priority to ${action.value}` : 'Clear priority';
      case 'set_assignee':  return `Assign to ${users.find(u => u.id === action.value)?.name ?? 'user'}`;
      case 'set_labels':    return action.value.length ? `Set labels: ${action.value.map(id => labels.find(l => l.id === id)?.name ?? id).join(', ')}` : 'Set no labels';
      case 'clear_labels':  return 'Remove all labels';
      case 'add_checklist': return action.value.length ? `Add checklist: ${action.value.map(id => checklistTemplates.find(t => t.id === id)?.name ?? id).join(', ')}` : 'Add checklist';
      case 'set_due_date':  return `Set due date to ${action.value}`;
      case 'set_due_date_offset': return action.value === 0 ? 'Set due date to arrival day' : `Set due date ${action.value} day${action.value === 1 ? '' : 's'} after arrival`;
      case 'strip_due_date': return 'Remove the due date';
      case 'move_completed':
      case 'move_on_due_date':
      case 'move_on_assigned':
      case 'move_on_focus':  return `Move to ${listName(action.value)}`;
      case 'move_on_label':  return `Move to ${listName(action.value.column_id)}`;
      default: return '';
    }
  };

  // Persist immediately — there is no separate Save step.
  const persist = async (next: ColumnAutomationAction[]) => {
    setActions(next);
    setSaving(true);
    try {
      await onSave(next);
      setSavedTick(true);
      setTimeout(() => setSavedTick(false), 1800);
    } finally {
      setSaving(false);
    }
  };

  const removeAction = (type: ColumnAutomationAction['type']) => {
    persist(actions.filter(a => a.type !== type));
  };

  const addAction = () => {
    let action: ColumnAutomationAction;
    if (newType === 'set_complete') {
      action = { type: 'set_complete', value: newValue === 'true' };
    } else if (newType === 'set_priority') {
      action = { type: 'set_priority', value: (newValue || null) as 'low' | 'medium' | 'high' | 'urgent' | null };
    } else if (newType === 'set_assignee') {
      action = { type: 'set_assignee', value: newValue };
    } else if (newType === 'set_labels') {
      action = { type: 'set_labels', value: newValue ? newValue.split(',').filter(Boolean) : [] };
    } else if (newType === 'clear_labels') {
      action = { type: 'clear_labels', value: true };
    } else if (newType === 'move_completed') {
      action = { type: 'move_completed', value: newValue };
    } else if (newType === 'set_due_date') {
      action = { type: 'set_due_date', value: newValue };
    } else if (newType === 'set_due_date_offset') {
      action = { type: 'set_due_date_offset', value: Math.max(0, parseInt(newValue, 10) || 0) };
    } else if (newType === 'strip_due_date') {
      action = { type: 'strip_due_date', value: true };
    } else if (newType === 'move_on_due_date') {
      action = { type: 'move_on_due_date', value: newValue };
    } else if (newType === 'move_on_assigned') {
      action = { type: 'move_on_assigned', value: newValue };
    } else if (newType === 'move_on_focus') {
      action = { type: 'move_on_focus', value: newValue };
    } else if (newType === 'move_on_label') {
      action = { type: 'move_on_label', value: { label_id: newValue, column_id: newColId } };
    } else {
      action = { type: 'add_checklist', value: newValue ? newValue.split(',').filter(Boolean) : [] };
    }
    // One rule per type — adding replaces any existing rule of the same type
    persist([...actions.filter(a => a.type !== newType), action]);
  };

  const selectedNewIds = newValue ? newValue.split(',').filter(Boolean) : [];

  const toggleChipValue = (id: string) => {
    const ids = newValue ? newValue.split(',').filter(Boolean) : [];
    const next = ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id];
    setNewValue(next.join(','));
  };

  // Action types whose primary value is a single destination list id
  const needsDestList = (['move_completed', 'move_on_due_date', 'move_on_assigned', 'move_on_focus'] as const).includes(newType as never);
  const needsUser = newType === 'set_assignee';

  const canAdd =
    (!needsDestList || newValue.trim() !== '') &&
    (!needsUser || newValue.trim() !== '') &&
    (newType !== 'set_due_date' || newValue.trim() !== '') &&
    (newType !== 'set_due_date_offset' || newValue.trim() !== '') &&
    (newType !== 'move_on_label' || (newValue.trim() !== '' && newColId.trim() !== ''));

  const destListSelect = (
    <select className="kb-input" value={newValue} onChange={e => setNewValue(e.target.value)}>
      <option value="">Choose a list…</option>
      {columns.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
    </select>
  );

  return (
    <div className="kb-modal-overlay" onClick={onClose}>
      <div className="kb-auto-modal" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="kb-import-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <SlidersHorizontal size={16} style={{ color: '#33B233' }} />
            <h3 className="kb-import-title">Automations — {column.title}</h3>
          </div>
          <button className="kb-btn-icon-sm" onClick={onClose}><X size={16} /></button>
        </div>

        <div className="kb-auto-body">
          <p className="kb-auto-hint">Rules run automatically as cards arrive in or change inside this list.</p>

          {/* Existing automations */}
          {actions.length > 0 ? (
            <div className="kb-auto-list">
              {actions.map(action => (
                <div key={action.type} className="kb-auto-row">
                  <div className="kb-auto-rule">
                    <span className="kb-auto-trigger">{describeTrigger(action)}</span>
                    <span className="kb-auto-arrow">→</span>
                    <span className="kb-auto-value">{describeAction(action)}</span>
                  </div>
                  <button
                    className="kb-btn-icon-sm"
                    onClick={() => removeAction(action.type)}
                    title="Remove rule"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="kb-auto-empty">No rules yet. Add one below.</div>
          )}

          {/* Add automation row */}
          <div className="kb-auto-add-section">
            <div className="kb-auto-add-label">Add a rule</div>
            <div className="kb-auto-add-row">
              <select
                className="kb-input"
                value={newType}
                onChange={e => setNewType(e.target.value as ColumnAutomationAction['type'])}
                style={{ flex: 1 }}
              >
                <optgroup label="When a card arrives in this list">
                  <option value="set_priority">Set priority</option>
                  <option value="set_assignee">Assign to someone</option>
                  <option value="set_labels">Set labels</option>
                  <option value="clear_labels">Remove all labels</option>
                  <option value="add_checklist">Add checklist</option>
                  <option value="set_complete">Mark complete / incomplete</option>
                  <option value="set_due_date">Set due date (specific date)</option>
                  <option value="set_due_date_offset">Set due date (days after arrival)</option>
                  <option value="strip_due_date">Remove due date</option>
                </optgroup>
                <optgroup label="When a card changes, move it">
                  <option value="move_completed">When completed</option>
                  <option value="move_on_due_date">When a due date is set</option>
                  <option value="move_on_assigned">When assigned</option>
                  <option value="move_on_focus">When focused</option>
                  <option value="move_on_label">When a label is added</option>
                </optgroup>
              </select>
            </div>

            {/* Dynamic value input */}
            <div className="kb-auto-value-input">
              {newType === 'set_complete' && (
                <select className="kb-input" value={newValue} onChange={e => setNewValue(e.target.value)}>
                  <option value="true">Mark complete</option>
                  <option value="false">Mark incomplete</option>
                </select>
              )}
              {newType === 'set_priority' && (
                <select className="kb-input" value={newValue} onChange={e => setNewValue(e.target.value)}>
                  <option value="">No priority</option>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              )}
              {newType === 'set_assignee' && (
                users.length > 0 ? (
                  <select className="kb-input" value={newValue} onChange={e => setNewValue(e.target.value)}>
                    <option value="">Select a person…</option>
                    {users.map(u => (
                      <option key={u.id} value={u.id}>{u.name}</option>
                    ))}
                  </select>
                ) : (
                  <span style={{ color: '#6b7280', fontSize: 12 }}>No people available</span>
                )
              )}
              {newType === 'set_labels' && (
                <div className="kb-auto-chips">
                  {labels.length === 0 ? (
                    <span style={{ color: '#6b7280', fontSize: 12 }}>No labels on this board</span>
                  ) : labels.map(l => (
                    <button
                      key={l.id}
                      className={`kb-auto-chip ${selectedNewIds.includes(l.id) ? 'selected' : ''}`}
                      onClick={() => toggleChipValue(l.id)}
                    >
                      <span className="kb-label-dot" style={{ background: l.color }} />
                      {l.name}
                    </button>
                  ))}
                </div>
              )}
              {newType === 'add_checklist' && (
                <div className="kb-auto-chips">
                  {checklistTemplates.length === 0 ? (
                    <span style={{ color: '#6b7280', fontSize: 12 }}>No checklist templates saved</span>
                  ) : checklistTemplates.map(t => (
                    <button
                      key={t.id}
                      className={`kb-auto-chip ${selectedNewIds.includes(t.id) ? 'selected' : ''}`}
                      onClick={() => toggleChipValue(t.id)}
                    >
                      <CheckSquare size={11} />
                      {t.name}
                    </button>
                  ))}
                </div>
              )}
              {needsDestList && (
                columns.length === 0
                  ? <span style={{ color: '#6b7280', fontSize: 12 }}>No other lists on this board</span>
                  : destListSelect
              )}
              {newType === 'set_due_date' && (
                <input
                  type="date"
                  className="kb-input"
                  value={newValue}
                  onChange={e => setNewValue(e.target.value)}
                />
              )}
              {newType === 'set_due_date_offset' && (
                <div className="kb-auto-offset">
                  <input
                    type="number"
                    min={0}
                    className="kb-input"
                    style={{ width: 80 }}
                    value={newValue}
                    onChange={e => setNewValue(e.target.value)}
                  />
                  <span style={{ color: '#9ca3af', fontSize: 13 }}>day(s) after the card arrives</span>
                </div>
              )}
              {newType === 'strip_due_date' && (
                <span style={{ color: '#6b7280', fontSize: 12 }}>Removes the due date from the card</span>
              )}
              {newType === 'move_on_label' && (
                labels.length === 0 || columns.length === 0 ? (
                  <span style={{ color: '#6b7280', fontSize: 12 }}>
                    {labels.length === 0 ? 'No labels on this board' : 'No other lists on this board'}
                  </span>
                ) : (
                  <div className="kb-auto-pair">
                    <div className="kb-auto-chips">
                      {labels.map(l => (
                        <button
                          key={l.id}
                          className={`kb-auto-chip ${newValue === l.id ? 'selected' : ''}`}
                          onClick={() => setNewValue(newValue === l.id ? '' : l.id)}
                        >
                          <span className="kb-label-dot" style={{ background: l.color }} />
                          {l.name}
                        </button>
                      ))}
                    </div>
                    <select className="kb-input" value={newColId} onChange={e => setNewColId(e.target.value)}>
                      <option value="">Move to which list…</option>
                      {columns.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
                    </select>
                  </div>
                )
              )}
            </div>

            <button
              className="kb-btn kb-btn-primary kb-auto-add-btn"
              onClick={addAction}
              disabled={!canAdd || saving}
            >
              <Plus size={14} />
              Add rule
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="kb-auto-footer">
          <span className="kb-auto-saved">
            {saving ? 'Saving…' : savedTick ? 'Saved' : 'Changes save automatically'}
          </span>
          <button className="kb-btn kb-btn-primary" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  );
}
