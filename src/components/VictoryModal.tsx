import React from 'react';
import { Award, Clock, HelpCircle, RotateCcw, X } from 'lucide-react';

interface VictoryModalProps {
  totalCount: number;
  elapsedSeconds: number;
  hintsUsed: number;
  onPlayAgain: () => void;
  onClose: () => void;
}

function formatDuration(sec: number): string {
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (hrs > 0) {
    return `${hrs}时${String(mins).padStart(2, '0')}分${String(s).padStart(2, '0')}秒`;
  }
  return `${mins}分${String(s).padStart(2, '0')}秒`;
}

export const VictoryModal: React.FC<VictoryModalProps> = ({
  totalCount,
  elapsedSeconds,
  hintsUsed,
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
          恭喜完成世界地理拼图！
        </h2>
        <p className="victory-subtitle">
          你已成功将全部 <strong>{totalCount}</strong> 个国家和地区还原至墨卡托地图的正确位置。
        </p>

        <div className="victory-stats">
          <div className="victory-stat-box">
            <Clock size={18} className="stat-icon" />
            <span className="stat-label">总用时</span>
            <strong className="stat-value">{formatDuration(elapsedSeconds)}</strong>
          </div>
          <div className="victory-stat-box">
            <HelpCircle size={18} className="stat-icon" />
            <span className="stat-label">求助次数</span>
            <strong className="stat-value">{hintsUsed} 次</strong>
          </div>
        </div>

        <div className="victory-actions">
          <button type="button" className="victory-btn-secondary" onClick={onClose}>
            欣赏地图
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
