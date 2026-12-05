import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Globe2,
  LocateFixed,
  Search,
  X,
} from 'lucide-react';
import type { FilterMode, PieceRuntimeState, PuzzlePieceData } from '../types/puzzle';

interface CountrySidebarProps {
  pieces: PuzzlePieceData[];
  pieceStates: Record<string, PieceRuntimeState>;
  selectedPieceId: string | null;
  inspectedPieceId: string | null;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onSelectFromList: (pieceId: string) => void;
  placedCount: number;
  totalCount: number;
}

export const CountrySidebar: React.FC<CountrySidebarProps> = ({
  pieces,
  pieceStates,
  selectedPieceId,
  inspectedPieceId,
  collapsed,
  onToggleCollapse,
  onSelectFromList,
  placedCount,
  totalCount,
}) => {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterMode>('all');
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  // Sort alphabetically by Chinese name for easy browsing
  const sortedPieces = useMemo(() => {
    return [...pieces].sort((a, b) => a.nameZh.localeCompare(b.nameZh, 'zh-Hans-CN'));
  }, [pieces]);

  const filteredPieces = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sortedPieces.filter((p) => {
      const placed = Boolean(pieceStates[p.id]?.placed);
      if (filter === 'unplaced' && placed) return false;
      if (filter === 'placed' && !placed) return false;
      if (!q) return true;
      return (
        p.nameZh.toLowerCase().includes(q) ||
        p.nameEn.toLowerCase().includes(q)
      );
    });
  }, [sortedPieces, pieceStates, filter, query]);

  // Auto-scroll selected or inspected country into view in sidebar
  const activeListId = selectedPieceId ?? inspectedPieceId;
  useEffect(() => {
    if (!activeListId || collapsed) return;
    const el = itemRefs.current[activeListId];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [activeListId, collapsed]);

  const unplacedCount = totalCount - placedCount;
  const percentage = totalCount > 0 ? (placedCount / totalCount) * 100 : 0;

  if (collapsed) {
    return (
      <div className="sidebar-collapsed-rail">
        <button
          type="button"
          className="sidebar-expand-btn"
          onClick={onToggleCollapse}
          title="展开国家名称列表"
          aria-label="展开国家名称列表"
        >
          <ChevronRight size={18} />
        </button>
        <div className="collapsed-progress-pill" title={`已还原 ${placedCount} / ${totalCount} (${percentage.toFixed(1)}%)`}>
          <Globe2 size={16} className="collapsed-globe-icon" />
          <span className="collapsed-count">{placedCount}/{totalCount}</span>
          <span className="collapsed-pct">{percentage.toFixed(0)}%</span>
        </div>
      </div>
    );
  }

  return (
    <aside className="country-sidebar" aria-label="国家与地区列表">
      <div className="sidebar-header">
        <div className="sidebar-brand">
          <div className="brand-icon">
            <Globe2 size={20} />
          </div>
          <div>
            <h1 className="sidebar-title">世界地理拼图</h1>
            <p className="sidebar-subtitle">墨卡托投影 · 全世界国家与地区</p>
          </div>
        </div>
        <button
          type="button"
          className="sidebar-collapse-btn"
          onClick={onToggleCollapse}
          title="收起列表"
          aria-label="收起列表"
        >
          <ChevronLeft size={18} />
        </button>
      </div>

      {/* Progress Summary Card */}
      <div className="progress-card">
        <div className="progress-top-row">
          <span className="progress-label">还原进度</span>
          <div className="progress-numbers">
            <strong className="progress-fraction">
              {placedCount} / {totalCount}
            </strong>
            <span className="progress-percent">({percentage.toFixed(1)}%)</span>
          </div>
        </div>
        <div className="progress-bar-track" role="progressbar" aria-valuenow={placedCount} aria-valuemin={0} aria-valuemax={totalCount}>
          <div className="progress-bar-fill" style={{ width: `${percentage}%` }} />
        </div>
        <div className="legend-row">
          <span className="legend-item">
            <span className="legend-swatch swatch-unplaced" />
            未还原 ({unplacedCount})
          </span>
          <span className="legend-item">
            <span className="legend-swatch swatch-placed" />
            已还原 ({placedCount})
          </span>
        </div>
      </div>

      {/* Search & Filter */}
      <div className="sidebar-controls">
        <div className="search-input-wrap">
          <Search size={15} className="search-icon" />
          <input
            type="text"
            className="search-input"
            placeholder="搜索国家或地区（中/英文）..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button
              type="button"
              className="search-clear-btn"
              onClick={() => setQuery('')}
              aria-label="清空搜索"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div className="filter-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'all'}
            className={`filter-tab ${filter === 'all' ? 'active' : ''}`}
            onClick={() => setFilter('all')}
          >
            全部 <span>{totalCount}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'unplaced'}
            className={`filter-tab ${filter === 'unplaced' ? 'active' : ''}`}
            onClick={() => setFilter('unplaced')}
          >
            未还原 <span>{unplacedCount}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'placed'}
            className={`filter-tab ${filter === 'placed' ? 'active' : ''}`}
            onClick={() => setFilter('placed')}
          >
            已还原 <span>{placedCount}</span>
          </button>
        </div>
      </div>

      {/* Scrollable Country Name List */}
      <div className="country-list" role="list">
        {filteredPieces.length === 0 ? (
          <div className="country-list-empty">未找到匹配的国家或地区</div>
        ) : (
          filteredPieces.map((piece) => {
            const placed = Boolean(pieceStates[piece.id]?.placed);
            const selected = piece.id === selectedPieceId;
            const inspected = placed && piece.id === inspectedPieceId;
            return (
              <button
                key={piece.id}
                ref={(node) => {
                  itemRefs.current[piece.id] = node;
                }}
                type="button"
                role="listitem"
                className={`country-list-item ${placed ? 'is-placed' : 'is-unplaced'} ${selected ? 'is-selected' : ''} ${inspected ? 'is-inspected' : ''}`}
                onClick={() => onSelectFromList(piece.id)}
              >
                <span className="country-status-icon">
                  {placed ? (
                    <CheckCircle2 size={16} className="status-check" />
                  ) : (
                    <span className="status-unplaced-dot" />
                  )}
                </span>
                <span className="country-names">
                  <span className="country-name-zh">{piece.nameZh}</span>
                  <span className="country-name-en">{piece.nameEn}</span>
                </span>
                <span
                  className="country-locate-hint"
                  title={placed ? '查看国家维基百科介绍并定位' : '选中并定位拼图块'}
                >
                  {placed ? <BookOpen size={14} /> : <LocateFixed size={14} />}
                </span>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
};
