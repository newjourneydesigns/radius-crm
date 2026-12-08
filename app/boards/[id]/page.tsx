'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useRouter, useParams, useSearchParams } from 'next/navigation';
import { useProjectBoard } from '../../../hooks/useProjectBoard';
import { useAuth } from '../../../contexts/AuthContext';
import ProtectedRoute from '../../../components/ProtectedRoute';
import { type BoardCard, type CardPriority, supabase } from '../../../lib/supabase';
import { Plus, ArrowLeft, Search, MoreHorizontal, Trash2, MessageSquare, CheckSquare, CalendarDays, Tag, X, ChevronLeft, ChevronRight, User, AlertCircle, Check, Globe, StickyNote, UserPlus, Download, Zap, Bold, Italic, Underline, Strikethrough, LinkIcon, Heading, ListBullet, ListOrdered, SlidersHorizontal, LayoutDashboard, ChevronsLeft, Archive } from '../../../components/icons/BoardIcons';
import { DateTime } from 'luxon';
import { CardDetailModal, PRIORITY_CONFIG, formatTimeAmPm } from '../../../components/boards/CardDetailModal';
import { useConfirm } from '../../../components/boards/ConfirmDialog';
import { kanbanStyles } from '../../../components/boards/kanbanStyles';
import InlineEdit from '../../../components/boards/InlineEdit';
import DueDateQuickPicker from '../../../components/boards/DueDateQuickPicker';
import KanbanCard from '../../../components/boards/KanbanCard';
import LabelManagerModal from '../../../components/boards/LabelManagerModal';
import BoardShareModal from '../../../components/boards/BoardShareModal';
import ImportLeadersModal from '../../../components/boards/ImportLeadersModal';
import ImportCcbEventModal from '../../../components/boards/ImportCcbEventModal';
import ListActionsModal from '../../../components/boards/ListActionsModal';
import ColumnAutomationsModal from '../../../components/boards/ColumnAutomationsModal';
import { COLUMN_COLORS, formatTime12, nextBusinessDay, LABEL_COLORS, buildCcbEventCardDescription } from '../../../components/boards/boardHelpers';

/* ═══════════════════════════════════════════════════════════
   Main Board Page
   ═══════════════════════════════════════════════════════════ */
function BoardPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const boardId = params?.id as string;
  const { user } = useAuth();
  const {
    board, fetchBoard, updateBoard, deleteBoard: deleteBoardFn,
    addColumn, updateColumn, deleteColumn, reorderColumns,
    addCard, updateCard, deleteCard, moveCard, moveToBoardCard, reorderCardsInColumn,
    addComment, updateComment, deleteComment,
    addChecklistItem, toggleChecklistItem, updateChecklistItemDueDate, deleteChecklistItem, renameChecklistItem, updateChecklistItemUrl, reorderChecklistItems,
    promoteUngroupedToGroup, addChecklistGroup, renameChecklistGroup, deleteChecklistGroup,
    fetchChecklistTemplates, saveChecklistTemplate, deleteChecklistTemplate, applyChecklistTemplate,
    checklistTemplates,
    addLabel, updateLabel, deleteLabel,
    assignCard, unassignCard, fetchSystemUsers,
    fetchBoardMembers, shareBoardWithUsers, unshareBoardUser,
    loading, setBoard,
    createNextRepeatCard,
  } = useProjectBoard();

  const { requestConfirm, confirmDialog } = useConfirm();
  const [filterPriority, setFilterPriority] = useState<CardPriority | ''>('');
  const [filterLabel, setFilterLabel] = useState('');
  const [filterDate, setFilterDate] = useState('');
  const [selectedCard, setSelectedCard] = useState<BoardCard | null>(null);
  const [addingCardCol, setAddingCardCol] = useState<string | null>(null);
  const [newCardTitle, setNewCardTitle] = useState('');
  const [quickAddLabels, setQuickAddLabels] = useState<string[]>([]);
  const [hashQuery, setHashQuery] = useState<string | null>(null);
  const [addingColumn, setAddingColumn] = useState(false);
  const [newColTitle, setNewColTitle] = useState('');
  const [showBoardMenu, setShowBoardMenu] = useState(false);
  const [editingBoardTitle, setEditingBoardTitle] = useState(false);
  const [showLabelManager, setShowLabelManager] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showNotePanel, setShowNotePanel] = useState(false);
  const [noteFormats, setNoteFormats] = useState({ bold: false, italic: false, underline: false, strikeThrough: false, heading: false, unorderedList: false, orderedList: false });
  const [showImportModal, setShowImportModal] = useState(false);
  const [showCcbEventImport, setShowCcbEventImport] = useState(false);
  const [dragCardId, setDragCardId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<string | null>(null);
  const [dragOverCardId, setDragOverCardId] = useState<string | null>(null);
  const [dragOverPos, setDragOverPos] = useState<'above' | 'below'>('below');
  const [listActionsColId, setListActionsColId] = useState<string | null>(null);
  const [automationsColId, setAutomationsColId] = useState<string | null>(null);
  const [colorPickerColId, setColorPickerColId] = useState<string | null>(null);
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const [searchExpanded, setSearchExpanded] = useState(false);
  const [showFilterDropdown, setShowFilterDropdown] = useState(false);

  // Cross-board card search
  const [cardSearch, setCardSearch] = useState('');
  const [cardSearchResults, setCardSearchResults] = useState<{ id: string; title: string; boardId: string; boardTitle: string; columnTitle: string }[]>([]);
  const [cardSearchIdx, setCardSearchIdx] = useState(0);
  const [boardView, setBoardView] = useState<'board' | 'list'>(() => {
    if (typeof window === 'undefined') return 'board';
    return (localStorage.getItem('boards-view-mode') as 'board' | 'list') || 'board';
  });
  useEffect(() => { localStorage.setItem('boards-view-mode', boardView); }, [boardView]);

  useEffect(() => {
    setCardSearchIdx(0);
    const term = cardSearch.trim();
    if (!term) { setCardSearchResults([]); return; }
    const t = setTimeout(async () => {
      const { data: cards } = await supabase
        .from('board_cards')
        .select('id, title, board_id, column_id')
        .or(`title.ilike.%${term}%,description.ilike.%${term}%`)
        .eq('is_archived', false)
        .limit(8);
      if (!cards || cards.length === 0) { setCardSearchResults([]); return; }
      const boardIds = Array.from(new Set(cards.map((c: any) => c.board_id as string)));
      const columnIds = Array.from(new Set(cards.map((c: any) => c.column_id as string)));
      const [{ data: boardRows }, { data: colRows }] = await Promise.all([
        supabase.from('project_boards').select('id, title').in('id', boardIds).eq('is_archived', false),
        supabase.from('board_columns').select('id, title').in('id', columnIds),
      ]);
      const boardMap = new Map((boardRows || []).map((b: any) => [b.id, b.title]));
      const colMap = new Map((colRows || []).map((c: any) => [c.id, c.title]));
      setCardSearchResults(cards
        .filter((c: any) => boardMap.has(c.board_id))
        .map((c: any) => ({
          id: c.id, title: c.title, boardId: c.board_id,
          boardTitle: boardMap.get(c.board_id) || 'Unknown Board',
          columnTitle: colMap.get(c.column_id) || 'Unknown Column',
        })));
    }, 300);
    return () => clearTimeout(t);
  }, [cardSearch]);

  const [collapsedSet, setCollapsedSet] = useState<Set<string>>(() => {
    if (typeof window === 'undefined') return new Set();
    try {
      const stored = localStorage.getItem(`collapsed-cols-${boardId}`);
      return stored ? new Set(JSON.parse(stored) as string[]) : new Set();
    } catch { return new Set(); }
  });
  const [dragExpandedList, setDragExpandedList] = useState<string | null>(null);
  useEffect(() => {
    if (collapsedSet.size === 0) {
      localStorage.removeItem(`collapsed-cols-${boardId}`);
    } else {
      localStorage.setItem(`collapsed-cols-${boardId}`, JSON.stringify([...collapsedSet]));
    }
  }, [collapsedSet, boardId]);

  const noteRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const noteSaveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const newCardRef = useRef<HTMLInputElement>(null);
  const newColRef = useRef<HTMLInputElement>(null);
  const boardMenuRef = useRef<HTMLDivElement>(null);
  const filterDropdownRef = useRef<HTMLDivElement>(null);
  const dueDatePickerRef = useRef<HTMLDivElement>(null);
  const [dueDateCardId, setDueDateCardId] = useState<string | null>(null);
  // Tracks which board id has had its move_completed automations reconciled this session
  const reconciledBoardRef = useRef<string | null>(null);

  // Close dropdowns on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (showBoardMenu && boardMenuRef.current && !boardMenuRef.current.contains(e.target as Node)) {
        setShowBoardMenu(false);
      }
      if (showFilterDropdown && filterDropdownRef.current && !filterDropdownRef.current.contains(e.target as Node)) {
        setShowFilterDropdown(false);
      }
      if (dueDateCardId && dueDatePickerRef.current && !dueDatePickerRef.current.contains(e.target as Node)) {
        setDueDateCardId(null);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showBoardMenu, showFilterDropdown, dueDateCardId]);
  const addingCardRef = useRef(false);
  const [hoveredCardId, setHoveredCardId] = useState<string | null>(null);

  useEffect(() => {
    if (boardId) {
      fetchBoard(boardId);
      fetchChecklistTemplates(boardId);
      localStorage.setItem('boards-last-route', `/boards/${boardId}`);
    }
  }, [boardId, fetchBoard, fetchChecklistTemplates]);

  // Reconcile move_completed automations on board open.
  // Cards completed elsewhere (e.g. the Today page) get is_complete=true but
  // never trigger the board's move_completed rule, so they stay in their old
  // column. When the board loads, sweep those into their destination column.
  useEffect(() => {
    if (!board || reconciledBoardRef.current === board.id) return;
    reconciledBoardRef.current = board.id;

    const strays = board.cards.filter(card => {
      if (!card.is_complete) return false;
      const col = board.columns.find(c => c.id === card.column_id);
      const moveAction = col?.automations?.find(a => a.type === 'move_completed');
      if (moveAction?.type !== 'move_completed') return false;
      // Skip if already in the destination column
      return moveAction.value !== card.column_id;
    });
    if (strays.length === 0) return;

    (async () => {
      for (const card of strays) {
        const col = board.columns.find(c => c.id === card.column_id);
        const moveAction = col?.automations?.find(a => a.type === 'move_completed');
        if (moveAction?.type === 'move_completed') {
          await moveCard(boardId, card.id, moveAction.value, 0);
        }
      }
    })();
  }, [board?.id, board?.cards, board?.columns, boardId, moveCard]);

  // Open card from ?card= query param (e.g. deep-linked from Today page)
  useEffect(() => {
    const cardParam = searchParams?.get('card');
    if (!cardParam || !board) return;
    const card = board.cards.find(c => c.id === cardParam);
    if (card) openCardDetail(card);
  }, [board?.id, searchParams]); // eslint-disable-line react-hooks/exhaustive-deps

  // Sync note content when board loads
  useEffect(() => {
    if (board?.notes != null && noteRef.current) {
      const html = board.notes;
      // Migrate plain text: convert newlines to <br> if no HTML tags present
      if (html && !/<[a-z][\s\S]*>/i.test(html)) {
        noteRef.current.innerHTML = html.replace(/\n/g, '<br>');
      } else {
        noteRef.current.innerHTML = html || '';
      }
    }
  }, [board?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveNoteNow = useCallback(() => {
    if (!noteRef.current || !board) return;
    if (noteSaveTimer.current) clearTimeout(noteSaveTimer.current);
    const html = noteRef.current.innerHTML;
    if (html !== (board.notes || '')) {
      updateBoard(boardId, { notes: html });
    }
  }, [board, boardId, updateBoard]);

  const handleNoteInput = useCallback(() => {
    if (noteSaveTimer.current) clearTimeout(noteSaveTimer.current);
    noteSaveTimer.current = setTimeout(saveNoteNow, 1500);
  }, [saveNoteNow]);

  const updateNoteFormats = useCallback(() => {
    if (!noteRef.current || !noteRef.current.contains(document.getSelection()?.anchorNode ?? null)) return;
    const sel = window.getSelection();
    const node = sel?.anchorNode?.parentElement;
    setNoteFormats({
      bold: document.queryCommandState('bold'),
      italic: document.queryCommandState('italic'),
      underline: document.queryCommandState('underline'),
      strikeThrough: document.queryCommandState('strikeThrough'),
      heading: !!node?.closest('h3'),
      unorderedList: document.queryCommandState('insertUnorderedList'),
      orderedList: document.queryCommandState('insertOrderedList'),
    });
  }, []);

  useEffect(() => {
    document.addEventListener('selectionchange', updateNoteFormats);
    return () => document.removeEventListener('selectionchange', updateNoteFormats);
  }, [updateNoteFormats]);

  const execNoteCmd = (cmd: string, value?: string) => {
    document.execCommand(cmd, false, value);
    noteRef.current?.focus();
  };

  const insertNoteLink = () => {
    const url = prompt('Enter URL:');
    if (url) document.execCommand('createLink', false, url);
    noteRef.current?.focus();
  };

  const closeNotePanel = useCallback(() => {
    saveNoteNow();
    setShowNotePanel(false);
  }, [saveNoteNow]);


  // When opening card detail, find the latest version from board state
  const openCardDetail = useCallback((card: BoardCard) => {
    setDueDateCardId(null);
    setSelectedCard(card);
  }, []);

  const handleQuickDueDateUpdate = useCallback(async (cardId: string, dueDate: string | null) => {
    const hadDueDateBefore = !!board?.cards.find(c => c.id === cardId)?.due_date;
    await updateCard(boardId, cardId, dueDate ? { due_date: dueDate } : { due_date: null, due_time: null });
    setDueDateCardId(null);
    if (dueDate) await runDueDateMoveAutomation(cardId, hadDueDateBefore);
  }, [boardId, updateCard, board]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Keyboard shortcuts (desktop only, acts on hovered card) ──
  useEffect(() => {
    const isMobile = window.matchMedia('(max-width: 768px)').matches;
    if (isMobile) return;

    const handler = (e: KeyboardEvent) => {
      // Ignore when typing in inputs, textareas, or contentEditable
      const tag = (e.target as HTMLElement).tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement).isContentEditable) return;
      // Ignore when a modal is open — the modal owns its own keyboard shortcuts
      if (selectedCard) return;

      if (!hoveredCardId || !board) return;
      const card = board.cards.find(c => c.id === hoveredCardId);
      if (!card) return;

      if (e.key === 'Enter') {
        e.preventDefault();
        openCardDetail(card);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        requestConfirm({ title: 'Delete card?', message: `Delete "${card.title}"?` }).then(ok => {
          if (ok) deleteCard(boardId, card.id);
        });
      } else if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        handleToggleComplete(card.id, !card.is_complete);
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        if (!user) return;
        const alreadyAssigned = (card.assignments || []).some(a => a.user_id === user.id);
        if (alreadyAssigned) {
          unassignCard(card.id, user.id);
        } else {
          (async () => { await assignCard(card.id, user.id); await runCardMoveTrigger(card.id, 'move_on_assigned'); })();
        }
      } else if (e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        setDueDateCardId(card.id);
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        const willFocus = !card.is_focused;
        (async () => {
          await updateCard(boardId, card.id, { is_focused: willFocus });
          if (willFocus) await runCardMoveTrigger(card.id, 'move_on_focus');
        })();
      } else if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        const sortedLabels = [...(board.labels || [])].sort((a, b) => a.name.localeCompare(b.name));
        const idx = e.key === '0' ? 9 : parseInt(e.key, 10) - 1;
        if (idx < sortedLabels.length) {
          const targetLabel = sortedLabels[idx];
          const currentIds = (card.labels || []).map(l => l.id);
          const isAdding = !currentIds.includes(targetLabel.id);
          const newIds = isAdding
            ? [...currentIds, targetLabel.id]
            : currentIds.filter(id => id !== targetLabel.id);
          (async () => {
            await updateCard(boardId, card.id, { label_ids: newIds });
            if (isAdding) await runCardMoveTrigger(card.id, 'move_on_label', [targetLabel.id]);
          })();
        }
      }
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [hoveredCardId, board, boardId, selectedCard, user, openCardDetail, deleteCard, updateCard, assignCard, unassignCard, requestConfirm]);

  useEffect(() => {
    if (selectedCard) setDueDateCardId(null);
  }, [selectedCard]);

  useEffect(() => {
    if (addingCardCol && newCardRef.current) newCardRef.current.focus();
  }, [addingCardCol]);

  useEffect(() => {
    if (addingColumn && newColRef.current) newColRef.current.focus();
  }, [addingColumn]);

  // ── Filtered cards ──
  const filteredCards = useMemo(() => {
    if (!board) return [];
    let cards = board.cards;
    // The cross-board search bar (cardSearch) also filters the current board in
    // place, so matching cards stay visible in their columns while the dropdown
    // surfaces hits on other boards.
    if (cardSearch.trim()) {
      const q = cardSearch.toLowerCase();
      cards = cards.filter(c =>
        c.title.toLowerCase().includes(q) ||
        c.description?.toLowerCase().includes(q) ||
        c.assignee?.toLowerCase().includes(q) ||
        (c.labels || []).some(l => l.name.toLowerCase().includes(q))
      );
    }
    if (filterPriority) {
      cards = cards.filter(c => c.priority === filterPriority);
    }
    if (filterLabel) {
      cards = cards.filter(c => (c.labels || []).some(l => l.id === filterLabel));
    }
    if (filterDate) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const todayStr = today.toISOString().split('T')[0];
      const endOfWeek = new Date(today);
      endOfWeek.setDate(today.getDate() + (7 - today.getDay()));
      const endOfWeekStr = endOfWeek.toISOString().split('T')[0];
      const endOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      const endOfMonthStr = endOfMonth.toISOString().split('T')[0];
      cards = cards.filter(c => {
        switch (filterDate) {
          case 'overdue': return c.due_date && c.due_date < todayStr;
          case 'today': return c.due_date === todayStr;
          case 'week': return c.due_date && c.due_date >= todayStr && c.due_date <= endOfWeekStr;
          case 'month': return c.due_date && c.due_date >= todayStr && c.due_date <= endOfMonthStr;
          case 'no-dates': return !c.start_date && !c.due_date;
          default: return true;
        }
      });
    }
    return cards;
  }, [board, cardSearch, filterPriority, filterLabel, filterDate]);

  const getColumnCards = useCallback((colId: string) => {
    return filteredCards.filter(c => c.column_id === colId).sort((a, b) => a.position - b.position);
  }, [filteredCards]);

  // ── Drag & Drop (native HTML5) ──
  const handleDragStart = (cardId: string) => {
    setDragCardId(cardId);
  };

  const handleDragOver = (e: React.DragEvent, colId: string) => {
    e.preventDefault();
    setDragOverCol(colId);
    setDragExpandedList(colId);
  };

  const handleCardDragOver = (e: React.DragEvent, cardId: string, colId: string) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const midY = rect.top + rect.height / 2;
    setDragOverCol(colId);
    setDragOverCardId(cardId);
    setDragOverPos(e.clientY < midY ? 'above' : 'below');
  };

  const handleDrop = async (e: React.DragEvent, colId: string) => {
    e.preventDefault();
    setDragOverCol(null);
    setDragOverCardId(null);
    setDragExpandedList(null);
    if (!dragCardId || !board) return;

    const cardsInCol = getColumnCards(colId);
    const draggedCard = board.cards.find(c => c.id === dragCardId);
    if (!draggedCard) return;

    const oldColId = draggedCard.column_id;
    const isSameColumn = oldColId === colId;

    // Figure out target index
    let targetIndex: number;
    if (dragOverCardId) {
      const hoverIdx = cardsInCol.findIndex(c => c.id === dragOverCardId);
      targetIndex = dragOverPos === 'above' ? hoverIdx : hoverIdx + 1;
    } else {
      targetIndex = cardsInCol.length;
    }

    // Build new card order for destination column
    const destCards = cardsInCol.filter(c => c.id !== dragCardId);
    if (isSameColumn) {
      const oldIdx = cardsInCol.findIndex(c => c.id === dragCardId);
      if (oldIdx < targetIndex) targetIndex--;
    }
    destCards.splice(targetIndex, 0, draggedCard);

    await reorderCardsInColumn(boardId, colId, destCards.map(c => c.id));

    // If cross-column, re-normalize source column and run automations
    if (!isSameColumn) {
      const sourceCards = getColumnCards(oldColId).filter(c => c.id !== dragCardId);
      if (sourceCards.length > 0) {
        await reorderCardsInColumn(boardId, oldColId, sourceCards.map(c => c.id));
      }
      await runColumnAutomations(dragCardId, colId);
      // If card has repeat rule and was dropped in the last column, create next occurrence
      if (draggedCard.repeat_rule && draggedCard.repeat_rule !== 'none' && draggedCard.due_date && board.columns.length > 0) {
        const lastCol = board.columns[board.columns.length - 1];
        if (colId === lastCol.id) {
          await createNextRepeatCard(draggedCard, board.columns[0].id);
        }
      }
    }

    setDragCardId(null);
  };

  const handleDragEnd = () => {
    setDragCardId(null);
    setDragOverCol(null);
    setDragOverCardId(null);
    setDragExpandedList(null);
  };

  const toggleCollapsed = (colId: string) => {
    setCollapsedSet(prev => {
      const next = new Set(prev);
      if (next.has(colId)) next.delete(colId); else next.add(colId);
      return next;
    });
  };

  // ── Column automations ──
  const runColumnAutomations = async (cardId: string, destColId: string) => {
    if (!board) return;
    const destCol = board.columns.find(c => c.id === destColId);
    const automations = destCol?.automations ?? [];
    if (automations.length === 0) return;

    const cardUpdates: Record<string, unknown> = {};
    for (const action of automations) {
      if (action.type === 'set_complete')  cardUpdates.is_complete = action.value;
      if (action.type === 'set_priority')  cardUpdates.priority    = action.value;
      if (action.type === 'set_assignee')  cardUpdates.assignee    = action.value;
      if (action.type === 'set_labels')    cardUpdates.label_ids   = action.value;
      if (action.type === 'clear_labels')  cardUpdates.label_ids   = [];
      if (action.type === 'set_due_date') {
        cardUpdates.due_date = action.value;
        cardUpdates.due_time = null;
      }
      if (action.type === 'set_due_date_offset') {
        cardUpdates.due_date = DateTime.now().plus({ days: action.value }).toISODate();
        cardUpdates.due_time = null;
      }
      if (action.type === 'strip_due_date') {
        cardUpdates.due_date = null;
        cardUpdates.due_time = null;
      }
    }
    if (Object.keys(cardUpdates).length > 0) {
      await updateCard(boardId, cardId, cardUpdates);
    }

    const checklistAction = automations.find(a => a.type === 'add_checklist');
    if (checklistAction?.type === 'add_checklist') {
      for (const templateId of checklistAction.value) {
        await applyChecklistTemplate(boardId, cardId, templateId);
      }
    }

    const moveCompletedAction = automations.find(a => a.type === 'move_completed');
    if (moveCompletedAction?.type === 'move_completed') {
      const card = board.cards.find(c => c.id === cardId);
      const isComplete = 'is_complete' in cardUpdates ? cardUpdates.is_complete : card?.is_complete;
      if (isComplete) {
        await moveCard(boardId, cardId, moveCompletedAction.value, 0);
      }
    }
  };

  // ── "Move when …" trigger automations ──
  // When a card in a list gains a due date, an assignee, focus, or a specific
  // label, move it to the list configured on that source column. addedLabelIds
  // is only relevant for the move_on_label trigger.
  const runCardMoveTrigger = async (
    cardId: string,
    trigger: 'move_on_due_date' | 'move_on_assigned' | 'move_on_focus' | 'move_on_label',
    addedLabelIds?: string[],
  ) => {
    if (!board) return;
    const card = board.cards.find(c => c.id === cardId);
    if (!card) return;
    const action = board.columns.find(c => c.id === card.column_id)?.automations?.find(a => a.type === trigger);
    if (!action) return;

    let destColId: string | undefined;
    if (action.type === 'move_on_label') {
      // Only fire when the specifically configured label was just added
      if (!addedLabelIds?.includes(action.value.label_id)) return;
      destColId = action.value.column_id;
    } else if (action.type === 'move_on_due_date' || action.type === 'move_on_assigned' || action.type === 'move_on_focus') {
      destColId = action.value;
    }
    if (destColId && destColId !== card.column_id) {
      await moveCard(boardId, cardId, destColId, 0);
    }
  };

  // Move when a due date is newly added (it had none before)
  const runDueDateMoveAutomation = async (cardId: string, hadDueDateBefore: boolean) => {
    if (hadDueDateBefore) return;
    await runCardMoveTrigger(cardId, 'move_on_due_date');
  };

  // ── Toggle complete (with move_completed automation) ──
  const handleToggleComplete = async (cardId: string, makeComplete: boolean) => {
    const card = board?.cards.find(c => c.id === cardId);
    await updateCard(boardId, cardId, { is_complete: makeComplete });
    if (makeComplete && board && card) {
      const col = board.columns.find(c => c.id === card.column_id);
      const moveAction = col?.automations?.find(a => a.type === 'move_completed');
      if (moveAction?.type === 'move_completed') {
        await moveCard(boardId, cardId, moveAction.value, 0);
      }
    }
  };

  // ── Quick add card ──
  const handleNewCardTitleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setNewCardTitle(val);
    const hashMatch = val.match(/#(\w*)$/);
    if (hashMatch) {
      setHashQuery(hashMatch[1]);
    } else {
      setHashQuery(null);
    }
  };

  const handleHashLabelSelect = (labelId: string) => {
    setNewCardTitle(prev => prev.replace(/#\w*$/, '').trimEnd());
    setQuickAddLabels(prev =>
      prev.includes(labelId) ? prev.filter(id => id !== labelId) : [...prev, labelId]
    );
    setHashQuery(null);
    newCardRef.current?.focus();
  };

  const handleQuickAddCard = async (colId: string) => {
    if (!newCardTitle.trim() || addingCardRef.current) return;
    addingCardRef.current = true;
    await addCard(boardId, { column_id: colId, title: newCardTitle, label_ids: quickAddLabels.length > 0 ? quickAddLabels : undefined });
    addingCardRef.current = false;
    setNewCardTitle('');
    setQuickAddLabels([]);
    setHashQuery(null);
    setAddingCardCol(null);
  };

  // ── Add column ──
  const handleAddColumn = async () => {
    if (!newColTitle.trim()) return;
    const usedColors = new Set(board?.columns.map(c => c.color) ?? []);
    const nextColor = COLUMN_COLORS.find(c => !usedColors.has(c)) ?? COLUMN_COLORS[(board?.columns.length ?? 0) % COLUMN_COLORS.length];
    await addColumn(boardId, newColTitle, nextColor);
    setNewColTitle('');
    setAddingColumn(false);
  };

  // Auto-open card from URL query param (e.g. from calendar click)
  useEffect(() => {
    const cardId = searchParams?.get('card');
    if (cardId && board && !selectedCard) {
      const card = board.cards.find(c => c.id === cardId);
      if (card) {
        setSelectedCard(card);
        // Clean up the URL param
        router.replace(`/boards/${boardId}`, { scroll: false });
      }
    }
  }, [board, searchParams, boardId, router, selectedCard]);

  // Keep selectedCard in sync with board
  const activeCard = useMemo(() => {
    if (!selectedCard || !board) return null;
    return board.cards.find(c => c.id === selectedCard.id) || null;
  }, [selectedCard, board]);

  if (loading && !board) {
    return (
      <div className="kb-root">
        <style>{kanbanStyles}</style>
        <div className="kb-loading">
          <div className="kb-spinner" />
          <p style={{ color: '#9ca3af' }}>Loading board...</p>
        </div>
      </div>
    );
  }

  if (!board) {
    return (
      <div className="kb-root">
        <style>{kanbanStyles}</style>
        <div className="kb-loading">
          <AlertCircle size={32} style={{ color: '#ef4444', marginBottom: 12 }} />
          <p style={{ color: '#9ca3af' }}>Board not found</p>
          <button className="kb-btn kb-btn-ghost" onClick={() => { localStorage.removeItem('boards-last-route'); router.push('/boards'); }} style={{ marginTop: 16 }}>
            <ArrowLeft size={14} /> Back to Boards
          </button>
        </div>
      </div>
    );
  }

  const columns = [...board.columns].sort((a, b) => a.position - b.position);
  const activeLabelSummaries = board.labels
    .map(label => ({
      label,
      count: board.cards.reduce((total, card) => (
        !card.is_complete && (card.labels || []).some(cardLabel => cardLabel.id === label.id) ? total + 1 : total
      ), 0),
    }))
    .filter(item => item.count > 0)
    .sort((a, b) => a.label.name.localeCompare(b.label.name));

  return (
    <div className="kb-root">
      <style>{kanbanStyles}</style>
      {confirmDialog}

      {/* ── Top bar ── */}
      <div className="kb-topbar">
        <div className="kb-topbar-left">
          <button className="kb-btn-icon" onClick={() => { localStorage.removeItem('boards-last-route'); router.push('/boards'); }} title="Back to boards">
            <ArrowLeft size={18} />
          </button>
          <InlineEdit
            value={board.title}
            onSave={title => updateBoard(boardId, { title })}
            className="kb-board-title"
          />
          {board.is_public && (
            <span className="kb-public-badge"><Globe size={11} /> Public</span>
          )}
          {board.user_id !== user?.id && (
            <span className="kb-public-badge kb-shared-badge"><User size={11} /> Shared</span>
          )}
          {board.is_archived && (
            <span className="kb-public-badge kb-archived-badge"><Archive size={11} /> Archived</span>
          )}
        </div>

        {activeLabelSummaries.length > 0 && (
          <div className="kb-board-label-summary" aria-label="Active board labels">
            {activeLabelSummaries.map(({ label, count }) => (
              <button
                key={label.id}
                type="button"
                className={`kb-board-label-badge ${filterLabel === label.id ? 'active' : ''}`}
                style={{
                  background: label.color,
                  borderColor: label.color,
                  boxShadow: filterLabel === label.id
                    ? `0 0 0 2px #0f1117, 0 0 0 4px ${label.color}88`
                    : `0 1px 8px ${label.color}38`,
                }}
                onClick={() => setFilterLabel(current => current === label.id ? '' : label.id)}
                title={`${count} card${count === 1 ? '' : 's'} labeled ${label.name}`}
              >
                <span className="kb-board-label-name">{label.name}</span>
                <span className="kb-board-label-count">{count}</span>
              </button>
            ))}
          </div>
        )}

        <div className="kb-topbar-right">
          {/* Filter dropdown */}
          <div ref={filterDropdownRef} style={{ position: 'relative' }}>
            <button
              className={`kb-filter-btn ${(filterPriority || filterLabel || filterDate) ? 'kb-filter-btn-active' : ''}`}
              onClick={() => setShowFilterDropdown(!showFilterDropdown)}
              title="Filters"
            >
              <SlidersHorizontal size={15} />
              {(filterPriority || filterLabel || filterDate) && (
                <span className="kb-filter-badge">
                  {[filterPriority, filterLabel, filterDate].filter(Boolean).length}
                </span>
              )}
            </button>
            {showFilterDropdown && (
              <>
                <div className="kb-click-away" onClick={() => setShowFilterDropdown(false)} />
                <div className="kb-filter-dropdown">
                  <div className="kb-filter-dropdown-title">Filters</div>
                  <label className="kb-filter-row-label">Priority</label>
                  <select
                    className="kb-filter-select"
                    value={filterPriority}
                    onChange={e => setFilterPriority(e.target.value as CardPriority | '')}
                  >
                    <option value="">All Priorities</option>
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                  {board.labels.length > 0 && (
                    <>
                      <label className="kb-filter-row-label">Label</label>
                      <select
                        className="kb-filter-select"
                        value={filterLabel}
                        onChange={e => setFilterLabel(e.target.value)}
                      >
                        <option value="">All Labels</option>
                        {board.labels.map(l => (
                          <option key={l.id} value={l.id}>{l.name}</option>
                        ))}
                      </select>
                    </>
                  )}
                  <label className="kb-filter-row-label">Date</label>
                  <select
                    className="kb-filter-select"
                    value={filterDate}
                    onChange={e => setFilterDate(e.target.value)}
                  >
                    <option value="">All Dates</option>
                    <option value="overdue">Overdue</option>
                    <option value="today">Due Today</option>
                    <option value="week">Due This Week</option>
                    <option value="month">Due This Month</option>
                    <option value="no-dates">No Dates</option>
                  </select>
                  {(filterPriority || filterLabel || filterDate) && (
                    <button
                      className="kb-filter-clear-btn"
                      onClick={() => { setFilterPriority(''); setFilterLabel(''); setFilterDate(''); }}
                    >
                      Clear All
                    </button>
                  )}
                </div>
              </>
            )}
          </div>

          {/* View toggle */}
          <div className="kb-view-toggle">
            <button
              className={`kb-view-btn ${boardView === 'board' ? 'active' : ''}`}
              onClick={() => setBoardView('board')}
              title="Board view"
            >
              <LayoutDashboard size={14} />
              <span className="kb-btn-label">Board</span>
            </button>
            <button
              className={`kb-view-btn ${boardView === 'list' ? 'active' : ''}`}
              onClick={() => setBoardView('list')}
              title="List view"
            >
              <ListBullet size={14} />
              <span className="kb-btn-label">List</span>
            </button>
            <button
              className="kb-view-btn"
              onClick={() => router.push(`/boards/calendar?board=${boardId}`)}
              title="Calendar view"
            >
              <CalendarDays size={14} />
              <span className="kb-btn-label">Calendar</span>
            </button>
            <button
              className={`kb-view-btn kb-view-btn-notes ${showNotePanel ? 'active kb-view-btn-notes-active' : ''}`}
              onClick={() => showNotePanel ? closeNotePanel() : setShowNotePanel(true)}
              title={showNotePanel ? 'Close Notes' : 'Open Notes'}
            >
              <StickyNote size={14} />
              <span className="kb-btn-label">Notes</span>
            </button>
          </div>

          {/* Board menu */}
          <div ref={boardMenuRef} style={{ position: 'relative' }}>
            <button className="kb-btn-icon" onClick={() => setShowBoardMenu(!showBoardMenu)}>
              <MoreHorizontal size={18} />
            </button>
            {showBoardMenu && (
              <>
                <div className="kb-click-away" onClick={() => setShowBoardMenu(false)} />
                <div className="kb-dropdown">
                  <button className="kb-dropdown-item" onClick={() => { setShowBoardMenu(false); localStorage.removeItem('boards-last-route'); router.push('/boards'); }}>
                    <ArrowLeft size={14} /> All Boards
                  </button>
                  <button className="kb-dropdown-item" onClick={() => { setShowBoardMenu(false); setShowLabelManager(true); }}>
                    <Tag size={14} /> Manage Labels
                  </button>
                  <button className="kb-dropdown-item" onClick={() => { setShowBoardMenu(false); setShowImportModal(true); }}>
                    <Download size={14} /> Import Circle Leaders
                  </button>
                  <button className="kb-dropdown-item" onClick={() => { setShowBoardMenu(false); setShowCcbEventImport(true); }}>
                    <CalendarDays size={14} /> Import from CCB Event
                  </button>
                  <button
                    className="kb-dropdown-item"
                    onClick={() => {
                      setShowShareModal(true);
                      setShowBoardMenu(false);
                    }}
                  >
                    <UserPlus size={14} /> Share Board
                  </button>
                  <button
                    className="kb-dropdown-item"
                    onClick={async () => {
                      await updateBoard(boardId, { is_archived: !board.is_archived });
                      setShowBoardMenu(false);
                    }}
                  >
                    <Archive size={14} /> {board.is_archived ? 'Unarchive Board' : 'Archive Board'}
                  </button>
                  <button
                    className="kb-dropdown-item danger"
                    onClick={async () => {
                      if (await requestConfirm({
                        title: 'Delete board?',
                        message: 'This board and all its cards will be deleted. This cannot be undone.',
                        confirmLabel: 'Delete Board',
                      })) {
                        await deleteBoardFn(boardId);
                        localStorage.removeItem('boards-last-route');
                        router.push('/boards');
                      }
                    }}
                  >
                    <Trash2 size={14} /> Delete Board
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {board.is_archived && (
        <div className="kb-archived-notice">
          <div>
            <strong>Archived board</strong>
            <span>Cards on this board are hidden from Today alerts, badges, emails, and push reminders.</span>
          </div>
          {board && (
            <button className="kb-btn kb-btn-primary" onClick={() => updateBoard(boardId, { is_archived: false })}>
              <Archive size={14} /> Unarchive
            </button>
          )}
        </div>
      )}

      {/* ── Cross-board card search ── */}
      <div className="kb-search-bar">
        <Search size={14} className="kb-search-bar-icon" />
        <input
          className="kb-search-bar-input"
          placeholder="Search cards across all boards..."
          value={cardSearch}
          onChange={e => setCardSearch(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'ArrowDown') setCardSearchIdx(i => Math.min(i + 1, cardSearchResults.length - 1));
            else if (e.key === 'ArrowUp') setCardSearchIdx(i => Math.max(i - 1, 0));
            else if (e.key === 'Enter' && cardSearchResults[cardSearchIdx]) {
              const r = cardSearchResults[cardSearchIdx];
              if (r.boardId === boardId) { const c = board?.cards.find(x => x.id === r.id); if (c) setSelectedCard(c); }
              else router.push(`/boards/${r.boardId}?card=${r.id}`);
              setCardSearch('');
            } else if (e.key === 'Escape') setCardSearch('');
          }}
        />
        {cardSearch && (
          <button onClick={() => setCardSearch('')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#6b7280', padding: 0, display: 'flex' }}>
            <X size={14} />
          </button>
        )}
        {cardSearchResults.length > 0 && cardSearch && (
          <div className="kb-search-global-dropdown">
            <div className="kb-search-global-label">Cards</div>
            {cardSearchResults.map((r, i) => (
              <div
                key={r.id}
                className={`kb-search-global-item${i === cardSearchIdx ? ' selected' : ''}`}
                onClick={() => {
                  if (r.boardId === boardId) { const c = board?.cards.find(x => x.id === r.id); if (c) setSelectedCard(c); }
                  else router.push(`/boards/${r.boardId}?card=${r.id}`);
                  setCardSearch('');
                }}
              >
                <span className="kb-search-global-title">{r.title}</span>
                <span className="kb-search-global-meta">{r.boardTitle} · {r.columnTitle}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── Label Manager Modal ── */}
      {showLabelManager && board && (
        <LabelManagerModal
          board={board}
          onAddLabel={addLabel}
          onUpdateLabel={updateLabel}
          onDeleteLabel={deleteLabel}
          onClose={() => setShowLabelManager(false)}
        />
      )}

      {showShareModal && board && (
        <BoardShareModal
          board={board}
          currentUserId={user?.id}
          fetchSystemUsers={fetchSystemUsers}
          fetchBoardMembers={fetchBoardMembers}
          shareBoardWithUsers={shareBoardWithUsers}
          unshareBoardUser={unshareBoardUser}
          updateBoard={updateBoard}
          onClose={() => setShowShareModal(false)}
        />
      )}

      {/* ── Import Circle Leaders Modal ── */}
      {showImportModal && board && (
        <ImportLeadersModal
          board={board}
          onImport={async (columnId, leaders) => {
            for (const leader of leaders) {
              const descLines = [
                leader.campus && `Campus: ${leader.campus}`,
                leader.circle_type && `Circle Type: ${leader.circle_type}`,
                leader.day && `Day: ${leader.day}`,
                leader.time && `Time: ${formatTime12(leader.time)}`,
                leader.phone && `Phone: ${leader.phone}`,
                leader.email && `Email: ${leader.email}`,
              ].filter(Boolean) as string[];
              const desc = descLines.length ? descLines.map(l => `<p>${l}</p>`).join('') : undefined;
              await addCard(boardId, { column_id: columnId, title: leader.name, description: desc || undefined, linked_leader_id: leader.id });
            }
          }}
          onClose={() => setShowImportModal(false)}
        />
      )}

      {/* ── Import from CCB Event Modal ── */}
      {showCcbEventImport && board && (
        <ImportCcbEventModal
          board={board}
          onImport={async ({ columnId, labelId, newLabel, people, eventName }) => {
            let finalLabelId = labelId;
            if (newLabel) {
              const createdLabel = await addLabel(boardId, newLabel.name, newLabel.color);
              if (!createdLabel) throw new Error('Could not create the label');
              finalLabelId = createdLabel.id;
            }
            const { data: { user: authUser } } = await supabase.auth.getUser();
            // One batched insert with explicit positions — a per-card addCard loop
            // reads stale client state and stacks every card at the same position.
            const { data: existing } = await supabase
              .from('board_cards')
              .select('position')
              .eq('column_id', columnId);
            const maxPos = (existing || []).reduce((m, c) => Math.max(m, c.position ?? -1), -1);
            const rows = people.map((p, i) => ({
              board_id: boardId,
              column_id: columnId,
              title: p.name,
              description: buildCcbEventCardDescription(p, eventName) || undefined,
              position: maxPos + 1 + i,
              created_by: authUser?.id || null,
            }));
            const { data: createdCards, error: insertErr } = await supabase
              .from('board_cards')
              .insert(rows)
              .select('id');
            if (insertErr) throw new Error(insertErr.message);
            if (finalLabelId && createdCards?.length) {
              const { error: labelErr } = await supabase
                .from('card_label_assignments')
                .insert(createdCards.map(c => ({ card_id: c.id, label_id: finalLabelId })));
              if (labelErr) throw new Error(labelErr.message);
            }
            await fetchBoard(boardId);
          }}
          onClose={() => setShowCcbEventImport(false)}
        />
      )}

      {/* ── List View ── */}
      {boardView === 'list' && (
        <div className="kb-list-view">
          {columns.map(col => {
            const colCards = getColumnCards(col.id);
            return (
              <div key={col.id} className="kb-list-group">
                <div className="kb-list-group-header">
                  <span className="kb-column-dot" style={{ background: col.color }} />
                  <span className="kb-list-group-title">{col.title}</span>
                  <span className="kb-list-group-count">{colCards.length}</span>
                  <button className="kb-btn-icon-sm" onClick={() => setAddingCardCol(col.id)} title="Add card"><Plus size={14} /></button>
                </div>
                {colCards.length === 0 && (
                  <div className="kb-list-empty">No cards</div>
                )}
                {colCards.map(card => {
                  const pri = PRIORITY_CONFIG[card.priority] || PRIORITY_CONFIG.medium;
                  const labels = card.labels || [];
                  const comments = card.comments || [];
                  const checklists = card.checklists || [];
                  const completedCount = checklists.filter(c => c.is_completed).length;
                  const listTodayStr = new Date().toISOString().split('T')[0];
                  const listIncompleteWithDue = checklists.filter(c => !c.is_completed && c.due_date);
                  const listClOverdue = listIncompleteWithDue.filter(c => c.due_date! < listTodayStr).length;
                  const listClDueToday = listIncompleteWithDue.filter(c => c.due_date === listTodayStr).length;
                  const now = new Date(); now.setHours(0,0,0,0);
                  const dueDate = card.due_date ? new Date(card.due_date + 'T00:00:00') : null;
                  const daysUntilDue = dueDate ? Math.ceil((dueDate.getTime() - now.getTime()) / 86400000) : null;
                  const isOverdue = daysUntilDue !== null && daysUntilDue < 0;
                  const isDueSoon = daysUntilDue !== null && daysUntilDue >= 0 && daysUntilDue <= 2;

                  return (
                    <div
                      key={card.id}
                      className={`kb-list-row ${card.is_complete ? 'kb-list-row-complete' : ''} ${hoveredCardId === card.id ? 'kb-card-hovered' : ''}`}
                      onClick={() => openCardDetail(card)}
                      onMouseEnter={() => setHoveredCardId(card.id)}
                      onMouseLeave={() => setHoveredCardId(prev => prev === card.id ? null : prev)}
                    >
                      {dueDateCardId === card.id && (
                        <div ref={dueDatePickerRef} className="kb-list-row-date-picker">
                          <DueDateQuickPicker
                            dueDate={card.due_date ?? null}
                            onSave={(dueDate) => handleQuickDueDateUpdate(card.id, dueDate)}
                            onClose={() => setDueDateCardId(null)}
                          />
                        </div>
                      )}
                      <button
                        className={`kb-card-complete-btn ${card.is_complete ? 'checked' : ''}`}
                        onClick={async (e) => {
                          e.stopPropagation();
                          await handleToggleComplete(card.id, !card.is_complete);
                        }}
                        title={card.is_complete ? 'Mark incomplete' : 'Mark complete'}
                      >
                        {card.is_complete ? <Check size={10} /> : null}
                      </button>
                      <span className="kb-list-priority" style={{ background: pri.color }} title={pri.label} />
                      <div className="kb-list-row-main">
                        <span className={`kb-list-row-title ${card.is_complete ? 'completed' : ''}`}>{card.title}</span>
                        {labels.length > 0 && (
                          <div className="kb-list-row-labels">
                            {labels.map(l => (
                              <span key={l.id} className="kb-list-row-label" style={{ background: l.color }}>{l.name}</span>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="kb-list-row-meta">
                        {card.assignee && (
                          <span className="kb-list-row-assignee"><User size={11} /> {card.assignee}</span>
                        )}
                        {(card.start_date || card.due_date) && (
                          <span className={`kb-list-row-date ${isOverdue ? 'overdue' : ''} ${isDueSoon ? 'due-soon' : ''}`}>
                            <CalendarDays size={11} />
                            {card.due_date
                              ? (isOverdue ? 'Overdue' : isDueSoon ? (daysUntilDue === 0 ? 'Today' : daysUntilDue === 1 ? 'Tomorrow' : 'In 2 days')
                                : new Date(card.due_date + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }))
                              : card.start_date && new Date(card.start_date + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
                            }
                            {card.due_date && card.due_time && ` · ${formatTimeAmPm(card.due_time)} Central`}
                          </span>
                        )}
                        {comments.length > 0 && (
                          <span className="kb-list-row-count"><MessageSquare size={11} /> {comments.length}</span>
                        )}
                        {checklists.length > 0 && (
                          <span className={`kb-list-row-count ${completedCount === checklists.length ? 'done' : ''} ${listClOverdue > 0 ? 'overdue' : listClDueToday > 0 ? 'due-today' : ''}`}>
                            <CheckSquare size={11} /> {completedCount}/{checklists.length}
                            {listClOverdue > 0 && <span className="kb-card-cl-badge overdue">{listClOverdue} overdue</span>}
                            {listClOverdue === 0 && listClDueToday > 0 && <span className="kb-card-cl-badge due-today">{listClDueToday} today</span>}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
                {addingCardCol === col.id && (
                  <div className="kb-list-quick-add">
                    <input
                      ref={newCardRef}
                      className="kb-input"
                      value={newCardTitle}
                      onChange={e => setNewCardTitle(e.target.value)}
                      placeholder="Card title..."
                      onKeyDown={e => {
                        if (e.key === 'Enter') handleQuickAddCard(col.id);
                        if (e.key === 'Escape') { setAddingCardCol(null); setNewCardTitle(''); }
                      }}
                    />
                    <div className="kb-quick-add-actions">
                      <button className="kb-btn kb-btn-primary kb-btn-sm" onClick={() => handleQuickAddCard(col.id)}>Add</button>
                      <button className="kb-btn-icon-sm" onClick={() => { setAddingCardCol(null); setNewCardTitle(''); }}><X size={14} /></button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* ── Kanban columns ── */}
      {boardView === 'board' && <div className="kb-columns-scroll">
        <div className="kb-columns">
          {columns.map(col => {
            const colCards = getColumnCards(col.id);
            const isCollapsed = collapsedSet.has(col.id) && dragExpandedList !== col.id;

            if (isCollapsed) {
              return (
                <div
                  key={col.id}
                  className={`kb-column-collapsed ${dragOverCol === col.id ? 'drag-over' : ''}`}
                  onClick={() => toggleCollapsed(col.id)}
                  onDragOver={e => { e.preventDefault(); setDragExpandedList(col.id); setDragOverCol(col.id); }}
                  onDragLeave={() => { setDragOverCol(null); setDragExpandedList(null); }}
                  onDrop={e => handleDrop(e, col.id)}
                  title={`Expand "${col.title}"`}
                >
                  <span className="kb-column-dot" style={{ background: col.color }} />
                  <span className="kb-column-count">{colCards.length}</span>
                  <span className="kb-column-collapsed-title">{col.title}</span>
                </div>
              );
            }

            return (
              <div
                key={col.id}
                className={`kb-column ${dragOverCol === col.id ? 'drag-over' : ''}`}
                onDragOver={e => handleDragOver(e, col.id)}
                onDragLeave={() => { setDragOverCol(null); setDragExpandedList(null); }}
                onDrop={e => handleDrop(e, col.id)}
              >
                {/* Column header */}
                <div className="kb-column-header">
                  <div className="kb-column-title-row">
                    <div className="kb-color-dot-wrapper">
                      <button
                        className="kb-column-dot"
                        style={{ background: col.color }}
                        onClick={() => setColorPickerColId(colorPickerColId === col.id ? null : col.id)}
                        title="Change column color"
                      />
                      {colorPickerColId === col.id && (
                        <>
                          <div className="kb-click-away" onClick={() => setColorPickerColId(null)} />
                          <div className="kb-color-picker-popover">
                            {COLUMN_COLORS.map(c => (
                              <button
                                key={c}
                                className={`kb-color-swatch${col.color === c ? ' active' : ''}`}
                                style={{ background: c }}
                                onClick={() => { updateColumn(boardId, col.id, { color: c }); setColorPickerColId(null); }}
                                title={c}
                              />
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                    <InlineEdit
                      value={col.title}
                      onSave={title => updateColumn(boardId, col.id, { title })}
                      className="kb-column-title"
                    />
                    <span className="kb-column-count">{colCards.length}</span>
                  </div>
                  <div className="kb-column-actions">
                    {columns.indexOf(col) > 0 && (
                      <button
                        className="kb-btn-icon-sm"
                        onClick={() => {
                          const idx = columns.indexOf(col);
                          const newOrder = columns.map((c, i) => {
                            if (i === idx - 1) return { id: c.id, position: columns[idx].position };
                            if (i === idx) return { id: c.id, position: columns[idx - 1].position };
                            return { id: c.id, position: c.position };
                          });
                          reorderColumns(boardId, newOrder);
                        }}
                        title="Move left"
                      >
                        <ChevronLeft size={14} />
                      </button>
                    )}
                    {columns.indexOf(col) < columns.length - 1 && (
                      <button
                        className="kb-btn-icon-sm"
                        onClick={() => {
                          const idx = columns.indexOf(col);
                          const newOrder = columns.map((c, i) => {
                            if (i === idx) return { id: c.id, position: columns[idx + 1].position };
                            if (i === idx + 1) return { id: c.id, position: columns[idx].position };
                            return { id: c.id, position: c.position };
                          });
                          reorderColumns(boardId, newOrder);
                        }}
                        title="Move right"
                      >
                        <ChevronRight size={14} />
                      </button>
                    )}
                    <button className="kb-btn-icon-sm" onClick={() => setAddingCardCol(col.id)} title="Add card">
                      <Plus size={14} />
                    </button>
                    <button className="kb-btn-icon-sm" onClick={() => toggleCollapsed(col.id)} title="Collapse list">
                      <ChevronsLeft size={14} />
                    </button>
                    <button className="kb-btn-icon-sm" onClick={() => setListActionsColId(col.id)} title="List actions">
                      <Zap size={14} />
                    </button>
                    <button
                      className={`kb-btn-icon-sm${(col.automations?.length ?? 0) > 0 ? ' kb-automations-active' : ''}`}
                      onClick={() => setAutomationsColId(col.id)}
                      title="Column automations"
                    >
                      <SlidersHorizontal size={14} />
                    </button>
                    <button
                      className="kb-btn-icon-sm"
                      onClick={async () => {
                        if (colCards.length > 0) {
                          if (!await requestConfirm({
                            title: 'Delete list?',
                            message: `Delete "${col.title}" and its ${colCards.length} card${colCards.length !== 1 ? 's' : ''}?`,
                          })) return;
                        }
                        deleteColumn(boardId, col.id);
                      }}
                      title="Delete column"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>

                {/* Cards */}
                <div className="kb-column-cards">
                  {colCards.map(card => (
                    <div
                      key={card.id}
                      draggable
                      onDragStart={() => handleDragStart(card.id)}
                      onDragEnd={handleDragEnd}
                      onDragOver={e => handleCardDragOver(e, card.id, col.id)}
                      onMouseEnter={() => setHoveredCardId(card.id)}
                      onMouseLeave={() => setHoveredCardId(prev => prev === card.id ? null : prev)}
                      className={`kb-card-wrapper ${
                        dragOverCardId === card.id && dragCardId !== card.id
                          ? `drop-${dragOverPos}` : ''
                      } ${hoveredCardId === card.id ? 'kb-card-hovered' : ''}`}
                    >
                      <KanbanCard
                        card={card}
                        onClick={() => openCardDetail(card)}
                        isDragging={dragCardId === card.id}
                        onToggleComplete={() => handleToggleComplete(card.id, !card.is_complete)}
                        onSnooze={() => handleQuickDueDateUpdate(card.id, nextBusinessDay(card.due_date))}
                      />
                      {dueDateCardId === card.id && (
                        <div ref={dueDatePickerRef}>
                          <DueDateQuickPicker
                            dueDate={card.due_date ?? null}
                            onSave={(dueDate) => handleQuickDueDateUpdate(card.id, dueDate)}
                            onClose={() => setDueDateCardId(null)}
                          />
                        </div>
                      )}
                    </div>
                  ))}

                  {/* Quick add */}
                  {addingCardCol === col.id && (
                    <div className="kb-quick-add">
                      <input
                        ref={newCardRef}
                        className="kb-input"
                        value={newCardTitle}
                        onChange={handleNewCardTitleChange}
                        placeholder="Card title… (# for labels)"
                        onKeyDown={e => {
                          if (e.key === 'Enter' && hashQuery === null) handleQuickAddCard(col.id);
                          if (e.key === 'Escape') {
                            if (hashQuery !== null) {
                              setNewCardTitle(prev => prev.replace(/#\w*$/, '').trimEnd());
                              setHashQuery(null);
                            } else {
                              setAddingCardCol(null);
                              setNewCardTitle('');
                              setQuickAddLabels([]);
                            }
                          }
                        }}
                      />
                      {hashQuery !== null && (
                        <div className="kb-hash-dropdown">
                          {(() => {
                            const filtered = board.labels.filter(l =>
                              l.name.toLowerCase().includes(hashQuery.toLowerCase())
                            );
                            const usedColors = new Set(board.labels.map(l => l.color));
                            const autoColor = LABEL_COLORS.find(c => !usedColors.has(c.hex))?.hex ?? LABEL_COLORS[0].hex;
                            const showCreate = hashQuery.trim().length > 0 && !board.labels.some(l => l.name.toLowerCase() === hashQuery.toLowerCase());
                            return (
                              <>
                                {filtered.map(l => (
                                  <button
                                    key={l.id}
                                    className={`kb-label-picker-item ${quickAddLabels.includes(l.id) ? 'selected' : ''}`}
                                    onMouseDown={e => { e.preventDefault(); handleHashLabelSelect(l.id); }}
                                  >
                                    <span className="kb-label-dot" style={{ background: l.color }} />
                                    {l.name}
                                  </button>
                                ))}
                                {showCreate && (
                                  <button
                                    className="kb-label-picker-item kb-hash-create"
                                    onMouseDown={async e => {
                                      e.preventDefault();
                                      const name = hashQuery.trim();
                                      const newLabel = await addLabel(boardId, name, autoColor);
                                      if (newLabel) {
                                        setNewCardTitle(prev => prev.replace(/#\w*$/, '').trimEnd());
                                        setQuickAddLabels(prev => [...prev, newLabel.id]);
                                        setHashQuery(null);
                                        newCardRef.current?.focus();
                                      }
                                    }}
                                  >
                                    <span className="kb-label-dot" style={{ background: autoColor }} />
                                    Create "{hashQuery}"
                                  </button>
                                )}
                                {filtered.length === 0 && !showCreate && (
                                  <p className="kb-hash-empty">No labels yet — open Label Manager to add some</p>
                                )}
                              </>
                            );
                          })()}
                        </div>
                      )}
                      {quickAddLabels.length > 0 && (
                        <div className="kb-label-chips" style={{ margin: '0 0 4px' }}>
                          {quickAddLabels.map(id => {
                            const l = board.labels.find(bl => bl.id === id);
                            if (!l) return null;
                            return (
                              <span key={id} className="kb-label-chip" style={{ background: l.color + '22', color: l.color, borderColor: l.color + '44' }}>
                                {l.name}
                                <button onMouseDown={e => { e.preventDefault(); setQuickAddLabels(prev => prev.filter(lid => lid !== id)); }} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, color: 'inherit', lineHeight: 1 }}>
                                  <X size={10} />
                                </button>
                              </span>
                            );
                          })}
                        </div>
                      )}
                      <div className="kb-quick-add-actions">
                        <button className="kb-btn kb-btn-primary kb-btn-sm" onClick={() => handleQuickAddCard(col.id)}>
                          Add Card
                        </button>
                        <button className="kb-btn-icon-sm" onClick={() => { setAddingCardCol(null); setNewCardTitle(''); setQuickAddLabels([]); setHashQuery(null); }}>
                          <X size={14} />
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Add card button at bottom */}
                {addingCardCol !== col.id && (
                  <button className="kb-add-card-btn" onClick={() => setAddingCardCol(col.id)}>
                    <Plus size={14} />
                    Add a card
                  </button>
                )}
              </div>
            );
          })}

          {/* Add column */}
          <div className="kb-add-column">
            {addingColumn ? (
              <div className="kb-add-column-form">
                <input
                  ref={newColRef}
                  className="kb-input"
                  value={newColTitle}
                  onChange={e => setNewColTitle(e.target.value)}
                  placeholder="Column title..."
                  onKeyDown={e => {
                    if (e.key === 'Enter') handleAddColumn();
                    if (e.key === 'Escape') { setAddingColumn(false); setNewColTitle(''); }
                  }}
                />
                <div className="kb-quick-add-actions">
                  <button className="kb-add-column-btn" onClick={handleAddColumn}>Add Column</button>
                  <button className="kb-btn-icon-sm" onClick={() => { setAddingColumn(false); setNewColTitle(''); }}>
                    <X size={14} />
                  </button>
                </div>
              </div>
            ) : (
              <button className="kb-add-column-btn" onClick={() => setAddingColumn(true)}>
                <Plus size={16} />
                Add Column
              </button>
            )}
          </div>
        </div>
      </div>}

      {/* ── Note Panel (slide-in from right) ── */}
      <div className={`kb-note-panel ${showNotePanel ? 'open' : ''}`}>
        <div className="kb-note-header">
          <div className="kb-note-header-title">
            <StickyNote size={16} />
            Board Notes
          </div>
          <button className="kb-note-close-btn" onClick={closeNotePanel} title="Close notes">
            <X size={18} />
          </button>
        </div>
        <div className="kb-note-toolbar">
          <button className={`kb-note-tool-btn${noteFormats.bold ? ' active' : ''}`} onMouseDown={e => { e.preventDefault(); execNoteCmd('bold'); }} title="Bold"><Bold size={14} /></button>
          <button className={`kb-note-tool-btn${noteFormats.italic ? ' active' : ''}`} onMouseDown={e => { e.preventDefault(); execNoteCmd('italic'); }} title="Italic"><Italic size={14} /></button>
          <button className={`kb-note-tool-btn${noteFormats.underline ? ' active' : ''}`} onMouseDown={e => { e.preventDefault(); execNoteCmd('underline'); }} title="Underline"><Underline size={14} /></button>
          <button className={`kb-note-tool-btn${noteFormats.strikeThrough ? ' active' : ''}`} onMouseDown={e => { e.preventDefault(); execNoteCmd('strikeThrough'); }} title="Strikethrough"><Strikethrough size={14} /></button>
          <div className="kb-note-tool-sep" />
          <button className={`kb-note-tool-btn${noteFormats.heading ? ' active' : ''}`} onMouseDown={e => { e.preventDefault(); execNoteCmd('formatBlock', '<h3>'); }} title="Heading"><Heading size={14} /></button>
          <button className={`kb-note-tool-btn${noteFormats.unorderedList ? ' active' : ''}`} onMouseDown={e => { e.preventDefault(); execNoteCmd('insertUnorderedList'); }} title="Bullet list"><ListBullet size={14} /></button>
          <button className={`kb-note-tool-btn${noteFormats.orderedList ? ' active' : ''}`} onMouseDown={e => { e.preventDefault(); execNoteCmd('insertOrderedList'); }} title="Numbered list"><ListOrdered size={14} /></button>
          <div className="kb-note-tool-sep" />
          <button className="kb-note-tool-btn" onMouseDown={e => { e.preventDefault(); insertNoteLink(); }} title="Insert link"><LinkIcon size={14} /></button>
        </div>
        <div className="kb-note-body">
          <div
            ref={noteRef}
            className="kb-note-editable"
            contentEditable
            suppressContentEditableWarning
            onInput={handleNoteInput}
            onBlur={saveNoteNow}
            onClick={e => {
              const target = e.target as HTMLElement;
              const anchor = target.closest('a');
              if (anchor) {
                e.preventDefault();
                window.open(anchor.href, '_blank', 'noopener,noreferrer');
              }
            }}
          />
        </div>
      </div>

      {/* ── Card detail modal ── */}
      {activeCard && (
        <CardDetailModal
          card={activeCard}
          board={board}
          onClose={() => setSelectedCard(null)}
          onUpdate={async (updates) => {
            const cardBeforeUpdate = board.cards.find(c => c.id === activeCard.id);
            const hadDueDateBefore = !!cardBeforeUpdate?.due_date;
            const prevLabelIds = (cardBeforeUpdate?.labels || []).map(l => l.id);
            await updateCard(boardId, activeCard.id, updates);
            if (updates.is_complete === true && cardBeforeUpdate) {
              const col = board.columns.find(c => c.id === cardBeforeUpdate.column_id);
              const moveAction = col?.automations?.find(a => a.type === 'move_completed');
              if (moveAction?.type === 'move_completed') {
                await moveCard(boardId, activeCard.id, moveAction.value, 0);
              }
            }
            if ('due_date' in updates && updates.due_date) {
              await runDueDateMoveAutomation(activeCard.id, hadDueDateBefore);
            }
            if (updates.is_focused === true) {
              await runCardMoveTrigger(activeCard.id, 'move_on_focus');
            }
            if ('label_ids' in updates && Array.isArray(updates.label_ids)) {
              const added = updates.label_ids.filter((id: string) => !prevLabelIds.includes(id));
              if (added.length) await runCardMoveTrigger(activeCard.id, 'move_on_label', added);
            }
          }}
          onDelete={async () => { await deleteCard(boardId, activeCard.id); setSelectedCard(null); }}
          onAddComment={async (content) => { await addComment(boardId, activeCard.id, content); }}
          onUpdateComment={async (commentId, content) => { await updateComment(boardId, activeCard.id, commentId, content); }}
          onDeleteComment={async (commentId) => { await deleteComment(boardId, activeCard.id, commentId); }}
          onAddChecklistItem={async (title, groupId) => { await addChecklistItem(boardId, activeCard.id, title, groupId); }}
          onToggleChecklistItem={async (itemId, val) => { await toggleChecklistItem(boardId, activeCard.id, itemId, val); }}
          onUpdateChecklistDueDate={async (itemId, dueDate) => { await updateChecklistItemDueDate(boardId, activeCard.id, itemId, dueDate); }}
          onRenameChecklistItem={async (itemId, title) => { await renameChecklistItem(boardId, activeCard.id, itemId, title); }}
          onUpdateChecklistItemUrl={async (itemId, url) => { await updateChecklistItemUrl(boardId, activeCard.id, itemId, url); }}
          onReorderChecklistItems={async (orderedItemIds) => { await reorderChecklistItems(boardId, activeCard.id, orderedItemIds); }}
          onDeleteChecklistItem={async (itemId) => { await deleteChecklistItem(boardId, activeCard.id, itemId); }}
          onPromoteUngrouped={async (title) => await promoteUngroupedToGroup(boardId, activeCard.id, title)}
          onAddChecklistGroup={async (title) => await addChecklistGroup(boardId, activeCard.id, title)}
          onRenameChecklistGroup={async (groupId, title) => { await renameChecklistGroup(boardId, activeCard.id, groupId, title); }}
          onDeleteChecklistGroup={async (groupId) => { await deleteChecklistGroup(boardId, activeCard.id, groupId); }}
          onConvertToCard={async (itemId, title, columnId) => {
            await addCard(boardId, { column_id: columnId, title });
            await deleteChecklistItem(boardId, activeCard.id, itemId);
          }}
          onMoveCard={async (newColumnId) => {
            await moveCard(boardId, activeCard.id, newColumnId, 0);
            await runColumnAutomations(activeCard.id, newColumnId);
          }}
          onMoveToBoardCard={async (targetBoardId, targetColumnId) => {
            await moveToBoardCard(activeCard.id, targetBoardId, targetColumnId);
          }}
          checklistTemplates={checklistTemplates}
          onSaveTemplate={async (name, items) => { await saveChecklistTemplate(boardId, name, items); }}
          onDeleteTemplate={async (templateId) => { await deleteChecklistTemplate(templateId); }}
          onApplyTemplate={async (templateId) => { await applyChecklistTemplate(boardId, activeCard.id, templateId); }}
          onAssignCard={async (userId) => { await assignCard(activeCard.id, userId); await runCardMoveTrigger(activeCard.id, 'move_on_assigned'); }}
          onUnassignCard={async (userId) => { await unassignCard(activeCard.id, userId); }}
          fetchSystemUsers={fetchSystemUsers}
          onDuplicate={async () => {
            const newCard = await addCard(boardId, {
              column_id: activeCard.column_id,
              title: activeCard.title + ' (copy)',
              description: activeCard.description || undefined,
              priority: activeCard.priority,
              start_date: activeCard.start_date || undefined,
              due_date: activeCard.due_date || undefined,
              due_time: activeCard.due_time || null,
              label_ids: (activeCard.labels || []).map(l => l.id),
            });
            if (newCard && activeCard.checklists?.length) {
              for (const item of activeCard.checklists) {
                await addChecklistItem(boardId, newCard.id, item.title);
              }
            }
          }}
        />
      )}

      {/* ── Keyboard Shortcuts Legend (desktop only) ── */}
      <div className="kb-shortcut-bar">
        <span className="kb-shortcut-hint">Hover a card &amp; press:</span>
        <span className="kb-shortcut-key"><kbd>Enter</kbd> Open</span>
        <span className="kb-shortcut-key"><kbd>D</kbd> Due date</span>
        <span className="kb-shortcut-key"><kbd>M</kbd> Assign to me</span>
        <span className="kb-shortcut-key"><kbd>C</kbd> Complete</span>
        <span className="kb-shortcut-key"><kbd>F</kbd> Focus</span>
        <span className="kb-shortcut-key"><kbd>Del</kbd> Delete</span>
      </div>

      {/* ── List Actions Modal ── */}
      {listActionsColId && board && (() => {
        const col = board.columns.find(c => c.id === listActionsColId);
        if (!col) return null;
        const colCards = board.cards.filter(c => c.column_id === col.id && !c.is_archived);
        return (
          <ListActionsModal
            column={col}
            cards={colCards}
            board={board}
            onUpdateCard={async (cardId, updates) => {
              const cardBefore = board.cards.find(c => c.id === cardId);
              const hadDueDateBefore = !!cardBefore?.due_date;
              const prevLabelIds = (cardBefore?.labels || []).map(l => l.id);
              await updateCard(boardId, cardId, updates);
              if ('due_date' in updates && updates.due_date) {
                await runDueDateMoveAutomation(cardId, hadDueDateBefore);
              }
              if ('label_ids' in updates && Array.isArray(updates.label_ids)) {
                const added = updates.label_ids.filter((id: string) => !prevLabelIds.includes(id));
                if (added.length) await runCardMoveTrigger(cardId, 'move_on_label', added);
              }
            }}
            onDeleteCard={async (cardId) => { await deleteCard(boardId, cardId); }}
            onMoveCard={async (cardId, newColId) => { await moveCard(boardId, cardId, newColId, 0); await runColumnAutomations(cardId, newColId); }}
            onAddChecklistItem={async (cardId, title) => { await addChecklistItem(boardId, cardId, title); }}
            checklistTemplates={checklistTemplates}
            onApplyTemplate={async (cardId, templateId) => { await applyChecklistTemplate(boardId, cardId, templateId); }}
            onSortCards={async (columnId, direction) => {
              const colCards = board.cards
                .filter(c => c.column_id === columnId && !c.is_archived)
                .sort((a, b) => {
                  if (direction === 'asc') return a.title.localeCompare(b.title);
                  if (direction === 'desc') return b.title.localeCompare(a.title);
                  // Sort by due date — cards without a due date go last
                  const da = a.due_date ? new Date(a.due_date).getTime() : Infinity;
                  const db = b.due_date ? new Date(b.due_date).getTime() : Infinity;
                  return direction === 'due_asc' ? da - db : db - da;
                });
              for (let i = 0; i < colCards.length; i++) {
                await updateCard(boardId, colCards[i].id, { position: i });
              }
            }}
            onMoveToBoardCards={async (targetBoardId, targetColumnId) => {
              const colCards = board.cards.filter(c => c.column_id === col.id && !c.is_archived);
              for (const card of colCards) {
                await moveToBoardCard(card.id, targetBoardId, targetColumnId);
              }
            }}
            onClose={() => setListActionsColId(null)}
          />
        );
      })()}

      {/* ── Column Automations Modal ── */}
      {automationsColId && board && (() => {
        const col = board.columns.find(c => c.id === automationsColId);
        if (!col) return null;
        return (
          <ColumnAutomationsModal
            column={col}
            columns={board.columns.filter(c => c.id !== col.id)}
            labels={board.labels}
            checklistTemplates={checklistTemplates}
            onSave={async (automations) => {
              await updateColumn(boardId, col.id, { automations });
            }}
            onClose={() => setAutomationsColId(null)}
          />
        );
      })()}
    </div>
  );
}

export default function Page() {
  return (
    <ProtectedRoute>
      <BoardPage />
    </ProtectedRoute>
  );
}
