'use client';

import { useState, useEffect, useCallback } from 'react';
import type { FullBoard } from '../../hooks/useProjectBoard';
import { supabase, type CircleLeader } from '../../lib/supabase';
import { Search, X, Check, Download } from '../icons/BoardIcons';
import { formatTime12 } from './boardHelpers';

/* ═══════════════════════════════════════════════════════════
   Import Circle Leaders Modal
   ═══════════════════════════════════════════════════════════ */
export default function ImportLeadersModal({
  board,
  onImport,
  onClose,
}: {
  board: FullBoard;
  onImport: (columnId: string, leaders: CircleLeader[]) => Promise<void>;
  onClose: () => void;
}) {
  const [leaders, setLeaders] = useState<CircleLeader[]>([]);
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [searchText, setSearchText] = useState('');
  const [targetColumn, setTargetColumn] = useState(board.columns[0]?.id || '');

  // Filter state
  const [filterCampus, setFilterCampus] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterCircleType, setFilterCircleType] = useState('');
  const [filterAcpd, setFilterAcpd] = useState('');

  // Unique filter options extracted from loaded data
  const [campuses, setCampuses] = useState<string[]>([]);
  const [statuses, setStatuses] = useState<string[]>([]);
  const [circleTypes, setCircleTypes] = useState<string[]>([]);
  const [acpds, setAcpds] = useState<string[]>([]);

  // Load leaders + extract filter options
  const fetchLeaders = useCallback(async () => {
    setLoading(true);
    try {
      let q = supabase
        .from('circle_leaders')
        .select('id, name, email, phone, campus, acpd, status, day, time, circle_type')
        .order('name');

      if (filterCampus) q = q.eq('campus', filterCampus);
      if (filterStatus) q = q.eq('status', filterStatus);
      if (filterCircleType) q = q.eq('circle_type', filterCircleType);
      if (filterAcpd) q = q.eq('acpd', filterAcpd);

      const { data, error } = await q;
      if (error) throw error;
      setLeaders(data || []);
      setSelected(new Set());
    } catch {
      setLeaders([]);
    } finally {
      setLoading(false);
    }
  }, [filterCampus, filterStatus, filterCircleType, filterAcpd]);

  // Load filter options on mount
  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from('circle_leaders')
        .select('campus, acpd, status, circle_type');
      if (data) {
        setCampuses(Array.from(new Set(data.map(d => d.campus).filter(Boolean))).sort());
        setStatuses(Array.from(new Set(data.map(d => d.status).filter(Boolean))).sort());
        setCircleTypes(Array.from(new Set(data.map(d => d.circle_type).filter(Boolean))).sort());
        setAcpds(Array.from(new Set(data.map(d => d.acpd).filter(Boolean))).sort());
      }
    })();
  }, []);

  // Re-fetch when filters change
  useEffect(() => { fetchLeaders(); }, [fetchLeaders]);

  // Name search (client-side on already-filtered set)
  const filtered = searchText
    ? leaders.filter(l => l.name.toLowerCase().includes(searchText.toLowerCase()))
    : leaders;

  const toggleSelect = (id: number) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (selected.size === filtered.length) setSelected(new Set());
    else setSelected(new Set(filtered.map(l => l.id)));
  };

  const handleImport = async () => {
    const toImport = filtered.filter(l => selected.has(l.id));
    if (!toImport.length || !targetColumn) return;
    setImporting(true);
    await onImport(targetColumn, toImport);
    setImporting(false);
    onClose();
  };

  return (
    <div className="kb-modal-overlay" onClick={onClose}>
      <div className="kb-import-modal" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="kb-import-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Download size={18} style={{ color: '#56c93f' }} />
            <h3 className="kb-import-title">Import Circle Leaders</h3>
          </div>
          <button className="kb-btn-icon-sm" onClick={onClose}><X size={16} /></button>
        </div>

        {/* Filters */}
        <div className="kb-import-filters">
          <select className="kb-input kb-import-select" value={filterCampus} onChange={e => setFilterCampus(e.target.value)}>
            <option value="">All Campuses</option>
            {campuses.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
          <select className="kb-input kb-import-select" value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
            <option value="">All Statuses</option>
            {statuses.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
          <select className="kb-input kb-import-select" value={filterCircleType} onChange={e => setFilterCircleType(e.target.value)}>
            <option value="">All Circle Types</option>
            {circleTypes.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
          <select className="kb-input kb-import-select" value={filterAcpd} onChange={e => setFilterAcpd(e.target.value)}>
            <option value="">All ACPDs</option>
            {acpds.map(a => <option key={a} value={a}>{a}</option>)}
          </select>
        </div>

        {/* Search + select all row */}
        <div className="kb-import-toolbar">
          <div className="kb-search-box" style={{ flex: 1 }}>
            <Search size={13} style={{ color: '#6b7280' }} />
            <input
              className="kb-search-input"
              value={searchText}
              onChange={e => setSearchText(e.target.value)}
              placeholder="Search by name..."
            />
            {searchText && <button className="kb-btn-icon-sm" onClick={() => setSearchText('')}><X size={11} /></button>}
          </div>
          <button className="kb-btn kb-btn-sm kb-btn-ghost" onClick={toggleAll}>
            {selected.size === filtered.length && filtered.length > 0 ? 'Deselect All' : 'Select All'}
          </button>
          <span className="kb-import-count">{selected.size} of {filtered.length} selected</span>
        </div>

        {/* Leader list */}
        <div className="kb-import-list">
          {loading ? (
            <div className="kb-import-empty">Loading...</div>
          ) : filtered.length === 0 ? (
            <div className="kb-import-empty">No leaders match the current filters</div>
          ) : (
            filtered.map(leader => (
              <div
                key={leader.id}
                className={`kb-import-row ${selected.has(leader.id) ? 'kb-import-row-selected' : ''}`}
                onClick={() => toggleSelect(leader.id)}
              >
                <div className={`kb-checkbox ${selected.has(leader.id) ? 'checked' : ''}`}>
                  {selected.has(leader.id) && <Check size={11} />}
                </div>
                <div className="kb-import-leader-info">
                  <span className="kb-import-leader-name">{leader.name}</span>
                  <span className="kb-import-leader-meta">
                    {[leader.campus, leader.circle_type, leader.day, formatTime12(leader.time)].filter(Boolean).join(' · ')}
                  </span>
                </div>
                {leader.status && (
                  <span className="kb-import-leader-status">{leader.status}</span>
                )}
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="kb-import-footer">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <label className="kb-import-label">Import into:</label>
            <select className="kb-input kb-import-select" value={targetColumn} onChange={e => setTargetColumn(e.target.value)}>
              {board.columns.map(col => (
                <option key={col.id} value={col.id}>{col.title}</option>
              ))}
            </select>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="kb-btn kb-btn-sm" onClick={onClose}>Cancel</button>
            <button
              className="kb-btn kb-btn-primary kb-btn-sm"
              onClick={handleImport}
              disabled={selected.size === 0 || !targetColumn || importing}
            >
              {importing ? 'Importing...' : `Import ${selected.size} Leader${selected.size !== 1 ? 's' : ''}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
