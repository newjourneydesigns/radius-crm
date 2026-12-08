'use client';

import { useState, useEffect } from 'react';
import type { FullBoard } from '../../hooks/useProjectBoard';
import { type BoardCard, type BoardColumn, type ChecklistTemplate, type ProjectBoard, supabase } from '../../lib/supabase';
import { Trash2, CheckSquare, CalendarDays, Tag, X, User, Flag, FolderKanban, Check, ArrowDownAZ } from '../icons/BoardIcons';

/* ═══════════════════════════════════════════════════════════
   List Actions Modal
   ═══════════════════════════════════════════════════════════ */
export default function ListActionsModal({
  column,
  cards,
  board,
  onUpdateCard,
  onDeleteCard,
  onMoveCard,
  onAddChecklistItem,
  checklistTemplates,
  onApplyTemplate,
  onSortCards,
  onMoveToBoardCards,
  onClose,
}: {
  column: BoardColumn;
  cards: BoardCard[];
  board: FullBoard;
  onUpdateCard: (cardId: string, updates: any) => Promise<void>;
  onDeleteCard: (cardId: string) => Promise<void>;
  onMoveCard: (cardId: string, newColumnId: string) => Promise<void>;
  onAddChecklistItem: (cardId: string, title: string) => Promise<void>;
  checklistTemplates: ChecklistTemplate[];
  onApplyTemplate: (cardId: string, templateId: string) => Promise<void>;
  onSortCards: (columnId: string, direction: 'asc' | 'desc' | 'due_asc' | 'due_desc') => Promise<void>;
  onMoveToBoardCards: (targetBoardId: string, targetColumnId: string) => Promise<void>;
  onClose: () => void;
}) {
  const [bulkDueDate, setBulkDueDate] = useState('');
  const [bulkAssignee, setBulkAssignee] = useState('');
  const [bulkPriority, setBulkPriority] = useState('');
  const [bulkLabel, setBulkLabel] = useState('');
  const [bulkMoveCol, setBulkMoveCol] = useState('');
  const [bulkMoveCompletedCol, setBulkMoveCompletedCol] = useState('');
  const [bulkChecklistItem, setBulkChecklistItem] = useState('');
  const [bulkTemplate, setBulkTemplate] = useState('');
  const [applying, setApplying] = useState(false);
  const [result, setResult] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [users, setUsers] = useState<{ id: string; name: string; email: string }[]>([]);
  const [allBoards, setAllBoards] = useState<ProjectBoard[]>([]);
  const [bulkTargetBoardId, setBulkTargetBoardId] = useState('');
  const [bulkTargetBoardColumns, setBulkTargetBoardColumns] = useState<{ id: string; title: string }[]>([]);
  const [bulkTargetColumnId, setBulkTargetColumnId] = useState('');

  useEffect(() => {
    supabase.from('users').select('id, name, email').order('name').then(({ data }) => {
      if (data) setUsers(data as { id: string; name: string; email: string }[]);
    });
    supabase.from('project_boards').select('id, title').eq('is_archived', false).order('created_at', { ascending: false })
      .then(({ data }) => { if (data) setAllBoards(data as ProjectBoard[]); });
  }, []);

  const handleBulkTargetBoardChange = async (boardId: string) => {
    setBulkTargetBoardId(boardId);
    setBulkTargetColumnId('');
    setBulkTargetBoardColumns([]);
    if (!boardId) return;
    const { data } = await supabase.from('board_columns').select('id, title').eq('board_id', boardId).order('position');
    if (data) {
      setBulkTargetBoardColumns(data);
      if (data.length > 0) setBulkTargetColumnId(data[0].id);
    }
  };

  const otherColumns = board.columns.filter(c => c.id !== column.id);

  const apply = async (label: string, fn: () => Promise<void>, count?: number) => {
    setApplying(true);
    setResult('');
    setConfirmDelete(false);
    try {
      await fn();
      const n = count ?? cards.length;
      setResult(`${label} applied to ${n} card${n !== 1 ? 's' : ''}`);
    } catch {
      setResult('Something went wrong');
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="kb-modal-overlay" onClick={onClose}>
      <div className="kb-list-actions-modal" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="kb-import-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="kb-column-dot" style={{ background: column.color }} />
            <h3 className="kb-import-title">List Actions — {column.title}</h3>
            <span className="kb-column-count">{cards.length} cards</span>
          </div>
          <button className="kb-btn-icon-sm" onClick={onClose}><X size={16} /></button>
        </div>

        <div className="kb-list-actions-body">
          {cards.length === 0 ? (
            <div className="kb-import-empty">No cards in this list</div>
          ) : (
            <>
              {/* 1. Set Due Date */}
              <div className="kb-list-action-row">
                <div className="kb-list-action-label"><CalendarDays size={13} /> Set Due Date</div>
                <div className="kb-list-action-controls">
                  <input
                    type="date"
                    className="kb-input"
                    value={bulkDueDate}
                    onChange={e => setBulkDueDate(e.target.value)}
                    style={{ flex: 1 }}
                  />
                  <button
                    className="kb-btn kb-btn-primary kb-btn-sm"
                    disabled={!bulkDueDate || applying}
                    onClick={() => apply('Due date', async () => {
                      for (const card of cards) await onUpdateCard(card.id, { due_date: bulkDueDate, due_time: null });
                    })}
                  >
                    Apply
                  </button>
                </div>
              </div>

              {/* 2. Strip Due Date */}
              <div className="kb-list-action-row">
                <div className="kb-list-action-label"><CalendarDays size={13} /> Strip Due Date</div>
                <div className="kb-list-action-controls">
                  <button
                    className="kb-btn kb-btn-primary kb-btn-sm"
                    disabled={applying}
                    onClick={() => apply('Strip due date', async () => {
                      for (const card of cards) await onUpdateCard(card.id, { due_date: null, due_time: null });
                    })}
                  >
                    Remove from All
                  </button>
                </div>
              </div>

              {/* 3. Set Assignee */}
              <div className="kb-list-action-row">
                <div className="kb-list-action-label"><User size={13} /> Set Assignee</div>
                <div className="kb-list-action-controls">
                  {users.length > 0 ? (
                    <select
                      className="kb-input kb-import-select"
                      value={bulkAssignee}
                      onChange={e => setBulkAssignee(e.target.value)}
                      style={{ flex: 1 }}
                    >
                      <option value="">Choose a member...</option>
                      {users.map(u => (
                        <option key={u.id} value={u.name}>{u.name}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      className="kb-input"
                      value={bulkAssignee}
                      onChange={e => setBulkAssignee(e.target.value)}
                      placeholder="Assignee name..."
                      style={{ flex: 1 }}
                    />
                  )}
                  <button
                    className="kb-btn kb-btn-primary kb-btn-sm"
                    disabled={!bulkAssignee.trim() || applying}
                    onClick={() => apply('Assignee', async () => {
                      for (const card of cards) await onUpdateCard(card.id, { assignee: bulkAssignee.trim() });
                    })}
                  >
                    Apply
                  </button>
                </div>
              </div>

              {/* 3. Set Priority */}
              <div className="kb-list-action-row">
                <div className="kb-list-action-label"><Flag size={13} /> Set Priority</div>
                <div className="kb-list-action-controls">
                  <select
                    className="kb-input kb-import-select"
                    value={bulkPriority}
                    onChange={e => setBulkPriority(e.target.value)}
                    style={{ flex: 1 }}
                  >
                    <option value="">Choose priority...</option>
                    <option value="none">None</option>
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                  <button
                    className="kb-btn kb-btn-primary kb-btn-sm"
                    disabled={!bulkPriority || applying}
                    onClick={() => apply('Priority', async () => {
                      const val = bulkPriority === 'none' ? null : bulkPriority;
                      for (const card of cards) await onUpdateCard(card.id, { priority: val });
                    })}
                  >
                    Apply
                  </button>
                </div>
              </div>

              {/* 4. Add Label */}
              {board.labels.length > 0 && (
                <div className="kb-list-action-row">
                  <div className="kb-list-action-label"><Tag size={13} /> Add Label</div>
                  <div className="kb-list-action-controls">
                    <select className="kb-input kb-import-select" value={bulkLabel} onChange={e => setBulkLabel(e.target.value)} style={{ flex: 1 }}>
                      <option value="">Choose a label...</option>
                      {board.labels.map(l => (
                        <option key={l.id} value={l.id}>{l.name}</option>
                      ))}
                    </select>
                    <button
                      className="kb-btn kb-btn-primary kb-btn-sm"
                      disabled={!bulkLabel || applying}
                      onClick={() => apply('Label', async () => {
                        for (const card of cards) {
                          const existing = (card.labels || []).map(l => l.id);
                          if (!existing.includes(bulkLabel)) {
                            await onUpdateCard(card.id, { label_ids: [...existing, bulkLabel] });
                          }
                        }
                      })}
                    >
                      Apply
                    </button>
                  </div>
                </div>
              )}

              {/* 5. Sort A-Z / Z-A */}
              <div className="kb-list-action-row">
                <div className="kb-list-action-label"><ArrowDownAZ size={13} /> Sort Cards</div>
                <div className="kb-list-action-controls">
                  <button
                    className="kb-btn kb-btn-primary kb-btn-sm"
                    disabled={applying}
                    onClick={() => apply('Sort A→Z', async () => { await onSortCards(column.id, 'asc'); })}
                  >
                    A → Z
                  </button>
                  <button
                    className="kb-btn kb-btn-primary kb-btn-sm"
                    disabled={applying}
                    onClick={() => apply('Sort Z→A', async () => { await onSortCards(column.id, 'desc'); })}
                  >
                    Z → A
                  </button>
                  <button
                    className="kb-btn kb-btn-primary kb-btn-sm"
                    disabled={applying}
                    onClick={() => apply('Sort Due ↑', async () => { await onSortCards(column.id, 'due_asc'); })}
                  >
                    Due ↑
                  </button>
                  <button
                    className="kb-btn kb-btn-primary kb-btn-sm"
                    disabled={applying}
                    onClick={() => apply('Sort Due ↓', async () => { await onSortCards(column.id, 'due_desc'); })}
                  >
                    Due ↓
                  </button>
                </div>
              </div>

              {/* 6. Mark All Complete / Incomplete */}
              <div className="kb-list-action-row">
                <div className="kb-list-action-label"><Check size={13} /> Mark All</div>
                <div className="kb-list-action-controls">
                  <button
                    className="kb-btn kb-btn-primary kb-btn-sm"
                    disabled={applying}
                    onClick={() => apply('Mark complete', async () => {
                      for (const card of cards) await onUpdateCard(card.id, { is_complete: true });
                    })}
                  >
                    Mark All Complete
                  </button>
                  <button
                    className="kb-btn kb-btn-sm"
                    disabled={applying}
                    style={{ background: 'rgba(99,102,241,0.08)', color: '#a5b4fc', border: '1px solid rgba(99,102,241,0.2)' }}
                    onClick={() => apply('Mark incomplete', async () => {
                      for (const card of cards) await onUpdateCard(card.id, { is_complete: false });
                    })}
                  >
                    Mark All Incomplete
                  </button>
                </div>
              </div>

              {/* 7. Add Checklist Item */}
              <div className="kb-list-action-row">
                <div className="kb-list-action-label"><CheckSquare size={13} /> Add Checklist Item</div>
                <div className="kb-list-action-controls">
                  <input
                    className="kb-input"
                    value={bulkChecklistItem}
                    onChange={e => setBulkChecklistItem(e.target.value)}
                    placeholder="Checklist item text..."
                    style={{ flex: 1 }}
                  />
                  <button
                    className="kb-btn kb-btn-primary kb-btn-sm"
                    disabled={!bulkChecklistItem.trim() || applying}
                    onClick={() => apply('Checklist item', async () => {
                      for (const card of cards) await onAddChecklistItem(card.id, bulkChecklistItem.trim());
                    })}
                  >
                    Apply
                  </button>
                </div>
              </div>

              {/* 8. Apply Checklist Template */}
              {checklistTemplates.length > 0 && (
                <div className="kb-list-action-row">
                  <div className="kb-list-action-label"><CheckSquare size={13} /> Apply Checklist Template</div>
                  <div className="kb-list-action-controls">
                    <select className="kb-input kb-import-select" value={bulkTemplate} onChange={e => setBulkTemplate(e.target.value)} style={{ flex: 1 }}>
                      <option value="">Choose a template...</option>
                      {checklistTemplates.map(t => (
                        <option key={t.id} value={t.id}>{t.name} ({t.items.length} items)</option>
                      ))}
                    </select>
                    <button
                      className="kb-btn kb-btn-primary kb-btn-sm"
                      disabled={!bulkTemplate || applying}
                      onClick={() => apply('Checklist template', async () => {
                        for (const card of cards) await onApplyTemplate(card.id, bulkTemplate);
                      })}
                    >
                      Apply
                    </button>
                  </div>
                </div>
              )}

              {/* 9. Move All Cards */}
              {otherColumns.length > 0 && (
                <div className="kb-list-action-row">
                  <div className="kb-list-action-label"><FolderKanban size={13} /> Move All Cards</div>
                  <div className="kb-list-action-controls">
                    <select className="kb-input kb-import-select" value={bulkMoveCol} onChange={e => setBulkMoveCol(e.target.value)} style={{ flex: 1 }}>
                      <option value="">Choose a list...</option>
                      {otherColumns.map(c => (
                        <option key={c.id} value={c.id}>{c.title}</option>
                      ))}
                    </select>
                    <button
                      className="kb-btn kb-btn-primary kb-btn-sm"
                      disabled={!bulkMoveCol || applying}
                      onClick={() => apply('Move', async () => {
                        for (const card of cards) await onMoveCard(card.id, bulkMoveCol);
                      })}
                    >
                      Move
                    </button>
                  </div>
                </div>
              )}

              {/* 10. Move All Completed Cards */}
              {otherColumns.length > 0 && (() => {
                const completedCards = cards.filter(c => c.is_complete);
                return (
                  <div className="kb-list-action-row">
                    <div className="kb-list-action-label"><FolderKanban size={13} /> Move All Completed</div>
                    <div className="kb-list-action-controls">
                      <select className="kb-input kb-import-select" value={bulkMoveCompletedCol} onChange={e => setBulkMoveCompletedCol(e.target.value)} style={{ flex: 1 }}>
                        <option value="">Choose a list...</option>
                        {otherColumns.map(c => (
                          <option key={c.id} value={c.id}>{c.title}</option>
                        ))}
                      </select>
                      <button
                        className="kb-btn kb-btn-primary kb-btn-sm"
                        disabled={!bulkMoveCompletedCol || applying || completedCards.length === 0}
                        onClick={() => apply('Move completed', async () => {
                          for (const card of completedCards) await onMoveCard(card.id, bulkMoveCompletedCol);
                        }, completedCards.length)}
                        title={completedCards.length === 0 ? 'No completed cards in this list' : undefined}
                      >
                        Move {completedCards.length > 0 ? `(${completedCards.length})` : ''}
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* 11. Move All Cards to Board */}
              <div className="kb-list-action-row">
                <div className="kb-list-action-label"><FolderKanban size={13} /> Move All to Board</div>
                <div className="kb-list-action-controls" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
                  <select
                    className="kb-input kb-import-select"
                    value={bulkTargetBoardId}
                    onChange={e => handleBulkTargetBoardChange(e.target.value)}
                  >
                    <option value="">Choose a board...</option>
                    {allBoards.filter(b => b.id !== board.id).map(b => (
                      <option key={b.id} value={b.id}>{b.title}</option>
                    ))}
                  </select>
                  {bulkTargetBoardId && (
                    <div style={{ display: 'flex', gap: 6 }}>
                      <select
                        className="kb-input kb-import-select"
                        value={bulkTargetColumnId}
                        onChange={e => setBulkTargetColumnId(e.target.value)}
                        style={{ flex: 1 }}
                      >
                        {bulkTargetBoardColumns.map(c => (
                          <option key={c.id} value={c.id}>{c.title}</option>
                        ))}
                      </select>
                      <button
                        className="kb-btn kb-btn-primary kb-btn-sm"
                        disabled={!bulkTargetColumnId || applying}
                        onClick={() => apply('Move to board', async () => {
                          await onMoveToBoardCards(bulkTargetBoardId, bulkTargetColumnId);
                        })}
                      >
                        Move
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* 12. Clear All Cards */}
              <div className="kb-list-action-row kb-list-action-danger">
                <div className="kb-list-action-label"><Trash2 size={13} /> Clear All Cards</div>
                <div className="kb-list-action-controls" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
                  {!confirmDelete ? (
                    <button
                      className="kb-btn kb-btn-sm kb-btn-danger"
                      disabled={applying}
                      onClick={() => setConfirmDelete(true)}
                    >
                      Delete {cards.length} Card{cards.length !== 1 ? 's' : ''}
                    </button>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, width: '100%' }}>
                      <span style={{ fontSize: 12, color: '#f87171' }}>
                        Delete all {cards.length} cards from &quot;{column.title}&quot;? This cannot be undone.
                      </span>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          className="kb-btn kb-btn-sm kb-btn-danger"
                          disabled={applying}
                          onClick={() => apply('Clear', async () => {
                            for (const card of cards) await onDeleteCard(card.id);
                          })}
                        >
                          Yes, Delete All
                        </button>
                        <button
                          className="kb-btn kb-btn-sm"
                          style={{ background: 'rgba(255,255,255,0.05)', color: '#9ca3af', border: '1px solid #2a2d3a' }}
                          onClick={() => setConfirmDelete(false)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {/* Result feedback */}
          {result && <div className="kb-list-action-result">{result}</div>}
        </div>
      </div>
    </div>
  );
}
