import React, { useMemo, useState } from 'react';
import {
  BookmarkPlus,
  Clock,
  History,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import {
  PUZZLE_MODES,
  type GameHistoryRecord,
  type PuzzleModeType,
} from '../types/puzzle';
import { formatDurationZh } from '../utils/history';

interface HistoryModalProps {
  records: GameHistoryRecord[];
  canSnapshotCurrent: boolean;
  onSnapshotCurrent: () => void;
  onDeleteRecord: (id: string) => void;
  onClearAll: () => void;
  onClose: () => void;
}

export const HistoryModal: React.FC<HistoryModalProps> = ({
  records,
  canSnapshotCurrent,
  onSnapshotCurrent,
  onDeleteRecord,
  onClearAll,
  onClose,
}) => {
  const [modeFilter, setModeFilter] = useState<'all' | PuzzleModeType>('all');
  const [confirmClear, setConfirmClear] = useState(false);

  const filteredRecords = useMemo(() => {
    const list =
      modeFilter === 'all'
        ? records
        : records.filter((r) => r.modeType === modeFilter);
    return [...list].sort((a, b) => b.completedAt - a.completedAt);
  }, [records, modeFilter]);

  // Best (shortest) completed duration per modeType
  const bestByMode = useMemo(() => {
    const best: Record<string, string> = {};
    const bestDur: Record<string, number> = {};
    for (const r of records) {
      if (!r.completed) continue;
      if (bestDur[r.modeType] == null || r.durationSeconds < bestDur[r.modeType]) {
        bestDur[r.modeType] = r.durationSeconds;
        best[r.modeType] = r.id;
      }
    }
    return best;
  }, [records]);

  const completedInFilter = filteredRecords.filter((r) => r.completed);
  const fastestInFilter = completedInFilter.length
    ? Math.min(...completedInFilter.map((r) => r.durationSeconds))
    : null;

  const modeList = Object.values(PUZZLE_MODES);

  return (
    <div
      className="victory-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="history-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="history-modal-card">
        <div className="history-modal-header">
          <div className="history-title-wrap">
            <div className="history-icon-badge">
              <History size={20} />
            </div>
            <div>
              <h2 id="history-modal-title" className="history-modal-title">
                解谜历史记录
              </h2>
              <p className="history-modal-subtitle">
                自动记录每次通关成绩，支持多种地理玩法分类查看
              </p>
            </div>
          </div>
          <button
            type="button"
            className="victory-close-btn"
            onClick={onClose}
            aria-label="关闭历史记录"
          >
            <X size={18} />
          </button>
        </div>

        {/* Mode Type Filter Bar */}
        <div className="history-toolbar">
          <div className="history-mode-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={modeFilter === 'all'}
              className={`history-mode-tab ${modeFilter === 'all' ? 'active' : ''}`}
              onClick={() => setModeFilter('all')}
            >
              全部类型 ({records.length})
            </button>
            {modeList.map((mode) => {
              const cnt = records.filter((r) => r.modeType === mode.type).length;
              return (
                <button
                  key={mode.type}
                  type="button"
                  role="tab"
                  aria-selected={modeFilter === mode.type}
                  className={`history-mode-tab ${modeFilter === mode.type ? 'active' : ''}`}
                  onClick={() => setModeFilter(mode.type)}
                >
                  {mode.shortLabel} ({cnt})
                </button>
              );
            })}
          </div>

          <div className="history-summary-chips">
            <span className="summary-chip">
              <Trophy size={13} />
              通关 {completedInFilter.length} 次
            </span>
            {fastestInFilter !== null && (
              <span className="summary-chip chip-best">
                <Clock size={13} />
                最快 {formatDurationZh(fastestInFilter)}
              </span>
            )}
          </div>
        </div>

        {/* Records Table */}
        <div className="history-table-wrap">
          {filteredRecords.length === 0 ? (
            <div className="history-empty-state">
              <History size={34} className="history-empty-icon" />
              <p className="history-empty-title">暂无历史记录</p>
              <p className="history-empty-desc">
                完成全部国家与地区还原后将自动写入历史记录，您也可以手动保存当前进度快照。
              </p>
            </div>
          ) : (
            <table className="history-table">
              <thead>
                <tr>
                  <th>解谜类型</th>
                  <th>日期</th>
                  <th>时间</th>
                  <th>还原时长</th>
                  <th>完成度 / 求助</th>
                  <th className="col-actions">操作</th>
                </tr>
              </thead>
              <tbody>
                {filteredRecords.map((rec) => {
                  const meta = PUZZLE_MODES[rec.modeType];
                  const accent = meta?.accent ?? 'blue';
                  const isBest = bestByMode[rec.modeType] === rec.id;
                  const pct =
                    rec.totalCount > 0
                      ? ((rec.placedCount / rec.totalCount) * 100).toFixed(1)
                      : '0.0';
                  return (
                    <tr key={rec.id}>
                      <td>
                        <span className={`mode-pill accent-${accent}`}>
                          {rec.modeLabel}
                        </span>
                      </td>
                      <td className="tabular-cell">{rec.date}</td>
                      <td className="tabular-cell">{rec.time}</td>
                      <td className="tabular-cell duration-cell">
                        <strong>{formatDurationZh(rec.durationSeconds)}</strong>
                        {isBest && (
                          <span className="best-badge" title="该模式最快通关纪录">
                            最快
                          </span>
                        )}
                      </td>
                      <td>
                        <span
                          className={`status-pill ${rec.completed ? 'is-done' : 'is-partial'}`}
                        >
                          {rec.completed
                            ? `已通关 ${rec.placedCount}/${rec.totalCount}`
                            : `进度 ${rec.placedCount}/${rec.totalCount} (${pct}%)`}
                        </span>
                        <span className="hint-count-meta">求助 {rec.hintsUsed} 次</span>
                      </td>
                      <td className="col-actions">
                        <button
                          type="button"
                          className="row-delete-btn"
                          onClick={() => onDeleteRecord(rec.id)}
                          title="删除此条记录"
                          aria-label="删除此条记录"
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer Actions */}
        <div className="history-modal-footer">
          <div className="history-footer-left">
            {canSnapshotCurrent && (
              <button
                type="button"
                className="history-snapshot-btn"
                onClick={onSnapshotCurrent}
              >
                <BookmarkPlus size={15} />
                记录当前进度到历史
              </button>
            )}
          </div>

          <div className="history-footer-right">
            {records.length > 0 && !confirmClear && (
              <button
                type="button"
                className="history-clear-btn"
                onClick={() => setConfirmClear(true)}
              >
                清空全部
              </button>
            )}
            {confirmClear && (
              <div className="history-confirm-inline">
                <span>确认清空？</span>
                <button
                  type="button"
                  className="history-clear-confirm-btn"
                  onClick={() => {
                    onClearAll();
                    setConfirmClear(false);
                  }}
                >
                  确认
                </button>
                <button
                  type="button"
                  className="history-clear-cancel-btn"
                  onClick={() => setConfirmClear(false)}
                >
                  取消
                </button>
              </div>
            )}
            <button type="button" className="victory-btn-secondary" onClick={onClose}>
              关闭
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
