import React from 'react';
import { Award, Clock, HelpCircle, History, RotateCcw, X } from 'lucide-react';
import { formatDurationZh } from '../utils/history';

interface VictoryModalProps {
  modeLabel: string;
  totalCount: number;
  elapsedSeconds: number;
  hintsUsed: number;
  onViewHistory: () => void;
  onPlayAgain: () => void;
  onClose: () => void;
}

export const VictoryModal: React.FC<VictoryModalProps> = ({
  modeLabel,
  totalCount,
  elapsedSeconds,
  hintsUsed,
  onViewHistory,
  onPlayAgain,
  onClose,
}) => {
  return (
    <div className="victory-overlay" role="dialog" aria-modal="true" aria-labelledby="victory-title">
      <div className="victory-card">
        <button type="button" className="victory-close-btn" onClick={onClose} aria-label="关闭">
          <X size={18} />
        </button>
        <div className="victory-badge">
          <Award size={36} />
        </div>
        <h2 id="victory-title" className="victory-title">
          恭喜完成{modeLabel}！
        </h2>
        <p className="victory-subtitle">
          你已成功将全部 <strong>{totalCount}</strong> 个国家和地区还原至墨卡托地图的正确位置，本次成绩已自动保存至历史记录。
        </p>

        <div className="victory-stats">
          <div className="victory-stat-box">
            <Clock size={18} className="stat-icon" />
            <span className="stat-label">还原时长</span>
            <strong className="stat-value">{formatDurationZh(elapsedSeconds)}</strong>
          </div>
          <div className="victory-stat-box">
            <HelpCircle size={18} className="stat-icon" />
            <span className="stat-label">求助次数</span>
            <strong className="stat-value">{hintsUsed} 次</strong>
          </div>
        </div>

        <div className="victory-actions">
          <button type="button" className="victory-btn-secondary" onClick={onViewHistory}>
            <History size={15} />
            历史记录
          </button>
          <button type="button" className="victory-btn-primary" onClick={onPlayAgain}>
            <RotateCcw size={16} />
            再来一局
          </button>
        </div>
      </div>
    </div>
  );
};
