'use client';

import React from 'react';
import type { BoardCard } from '../../lib/supabase';
import { MessageSquare, CheckSquare, CalendarDays, Clock, User, Check, LinkIcon, Repeat2, Star, ImageIcon } from '../icons/BoardIcons';
import { buildRepeatLabel, type TodoRepeatRule } from '../../lib/todoRecurrence';
import { PRIORITY_CONFIG, formatTimeAmPm } from './CardDetailModal';

/* ═══════════════════════════════════════════════════════════
   KanbanCard
   ═══════════════════════════════════════════════════════════ */
export default function KanbanCard({
  card,
  onClick,
  isDragging,
  onToggleComplete,
  onSnooze,
}: {
  card: BoardCard;
  onClick: () => void;
  isDragging?: boolean;
  onToggleComplete: () => void;
  onSnooze: () => void;
}) {
  const pri = PRIORITY_CONFIG[card.priority] || PRIORITY_CONFIG.medium;
  const labels = card.labels || [];
  const comments = card.comments || [];
  const checklists = card.checklists || [];
  const completedCount = checklists.filter(c => c.is_completed).length;
  const todayStr = new Date().toISOString().split('T')[0];
  const incompleteWithDue = checklists.filter(c => !c.is_completed && c.due_date);
  const checklistOverdue = incompleteWithDue.filter(c => c.due_date! < todayStr).length;
  const checklistDueToday = incompleteWithDue.filter(c => c.due_date === todayStr).length;

  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const dueDate = card.due_date ? new Date(card.due_date + 'T00:00:00') : null;
  const daysUntilDue = dueDate ? Math.ceil((dueDate.getTime() - now.getTime()) / 86400000) : null;
  const isOverdue = daysUntilDue !== null && daysUntilDue < 0;
  const isDueSoon = daysUntilDue !== null && daysUntilDue >= 0 && daysUntilDue <= 2;

  const handleCompleteToggle = async (e: React.MouseEvent) => {
    e.stopPropagation();
    onToggleComplete();
  };

  return (
    <div
      className={`kb-card ${isDragging ? 'dragging' : ''} ${card.is_complete ? 'kb-card-complete' : ''}`}
      onClick={onClick}
      draggable
    >
      {/* Labels */}
      {labels.length > 0 && (
        <div className="kb-card-labels">
          {labels.map(l => (
            <span key={l.id} className="kb-card-label" style={{ background: l.color }} title={l.name}>
              {l.name}
            </span>
          ))}
        </div>
      )}

      {/* Title with complete checkbox */}
      <div className="kb-card-title-row">
        <button
          className={`kb-card-complete-btn ${card.is_complete ? 'checked' : ''}`}
          onClick={handleCompleteToggle}
          title={card.is_complete ? 'Mark incomplete' : 'Mark complete'}
        >
          {card.is_complete ? <Check size={10} /> : null}
        </button>
        <p className={`kb-card-title ${card.is_complete ? 'completed' : ''}`}>{card.title}</p>
      </div>

      {/* Schedule — date/time on its own row with the snooze button directly beneath it */}
      {(card.start_date || card.due_date) && (
        <div className="kb-card-schedule">
          <span className={`kb-card-dates ${isOverdue ? 'overdue' : ''} ${isDueSoon ? 'due-soon' : ''}`}>
            <CalendarDays size={10} />
            {card.start_date && (
              <span>{new Date(card.start_date + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
            )}
            {card.start_date && card.due_date && <span className="kb-card-date-sep">→</span>}
            {card.due_date && (
              <span>
                {isOverdue ? 'Overdue' : isDueSoon ? (daysUntilDue === 0 ? 'Today' : daysUntilDue === 1 ? 'Tomorrow' : 'In 2 days') : new Date(card.due_date + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                {card.due_time && ` · ${formatTimeAmPm(card.due_time)} Central`}
              </span>
            )}
          </span>

          {/* Snooze to next business day */}
          {(isOverdue || daysUntilDue === 0) && (
            <button
              className="kb-card-snooze"
              onClick={(e) => { e.stopPropagation(); onSnooze(); }}
              title="Snooze to next business day (Mon–Thu)"
            >
              <Clock size={10} /> Snooze
            </button>
          )}
        </div>
      )}

      {/* Metadata row */}
      <div className="kb-card-meta">
        {/* Repeat indicator */}
        {card.repeat_rule && card.repeat_rule !== 'none' && (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, color: '#33B233', fontSize: 10 }} title={
            card.repeat_rule === 'daily' && card.repeat_days?.length
              ? `Repeats on ${card.repeat_days.map(d => ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][d]).join(', ')}`
              : buildRepeatLabel((card.repeat_rule as TodoRepeatRule), card.repeat_interval || 1)
          }>
            <Repeat2 size={10} />
          </span>
        )}

        {/* Focus indicator */}
        {card.is_focused && (
          <span title="Focus card" style={{ display: 'inline-flex', alignItems: 'center', color: '#f59e0b' }}>
            <Star size={11} />
          </span>
        )}

        {/* Right side: comment/checklist counts */}
        <span className="kb-card-counts">
          {card.screenshot_url && (
            <span className="kb-card-count" title="Has screenshot"><ImageIcon size={10} /></span>
          )}
          {comments.length > 0 && (
            <span className="kb-card-count"><MessageSquare size={10} /> {comments.length}</span>
          )}
          {checklists.length > 0 && (
            <span className={`kb-card-count ${completedCount === checklists.length ? 'done' : ''} ${checklistOverdue > 0 ? 'overdue' : checklistDueToday > 0 ? 'due-today' : ''}`}>
              <CheckSquare size={10} /> {completedCount}/{checklists.length}
              {checklistOverdue > 0 && <span className="kb-card-cl-badge overdue" title={`${checklistOverdue} overdue`}>{checklistOverdue} overdue</span>}
              {checklistOverdue === 0 && checklistDueToday > 0 && <span className="kb-card-cl-badge due-today" title={`${checklistDueToday} due today`}>{checklistDueToday} today</span>}
            </span>
          )}
        </span>
      </div>

      {/* Assignees */}
      {(card.assignments || []).length > 0 && (
        <div className="kb-card-assignee">
          <User size={10} />
          {(card.assignments || []).map(a => a.users?.name || 'Unknown').join(', ')}
        </div>
      )}

      {/* Linked Circle Leader */}
      {card.linked_leader_id && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 4, fontSize: 10, color: '#56c93f' }}>
          <LinkIcon size={9} />
          <span>Circle Leader</span>
        </div>
      )}
    </div>
  );
}
