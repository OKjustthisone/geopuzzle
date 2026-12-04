import React from 'react';
import {
  CircleDot,
  Eye,
  EyeOff,
  Map,
  Maximize2,
  Minus,
  Plus,
} from 'lucide-react';

interface BottomControlsProps {
  scale: number;
  showBaseOutlines: boolean;
  showMicroMarkers: boolean;
  showHoverTooltip: boolean;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetView: () => void;
  onToggleBaseOutlines: () => void;
  onToggleMicroMarkers: () => void;
  onToggleHoverTooltip: () => void;
}

export const BottomControls: React.FC<BottomControlsProps> = ({
  scale,
  showBaseOutlines,
  showMicroMarkers,
  showHoverTooltip,
  onZoomIn,
  onZoomOut,
  onResetView,
  onToggleBaseOutlines,
  onToggleMicroMarkers,
  onToggleHoverTooltip,
}) => {
  return (
    <div className="bottom-right-controls">
      <div className="map-toggle-group">
        <button
          type="button"
          className={`map-toggle-btn ${showBaseOutlines ? 'active' : ''}`}
          onClick={onToggleBaseOutlines}
          title={showBaseOutlines ? '隐藏底图国界轮廓（高难模式）' : '显示底图国界轮廓'}
        >
          <Map size={15} />
          <span>底图轮廓</span>
        </button>
        <button
          type="button"
          className={`map-toggle-btn ${showMicroMarkers ? 'active' : ''}`}
          onClick={onToggleMicroMarkers}
          title="为袖珍国家和岛屿显示便于点击的小圆点标记"
        >
          <CircleDot size={15} />
          <span>小岛标记</span>
        </button>
        <button
          type="button"
          className={`map-toggle-btn ${showHoverTooltip ? 'active' : ''}`}
          onClick={onToggleHoverTooltip}
          title={
            showHoverTooltip
              ? '关闭未还原拼图块的悬停国名提示（已还原国家始终显示）'
              : '开启未还原拼图块的悬停国名提示（已还原国家始终显示）'
          }
        >
          {showHoverTooltip ? <Eye size={15} /> : <EyeOff size={15} />}
          <span>悬停提示</span>
        </button>
      </div>

      <div className="zoom-controls-group">
        <button
          type="button"
          className="zoom-btn"
          onClick={onZoomOut}
          title="缩小 (-)"
          aria-label="缩小地图"
        >
          <Minus size={16} />
        </button>
        <span className="zoom-readout" title="当前缩放倍率">
          {scale < 10 ? scale.toFixed(1) : Math.round(scale)}x
        </span>
        <button
          type="button"
          className="zoom-btn"
          onClick={onZoomIn}
          title="放大 (+)"
          aria-label="放大地图"
        >
          <Plus size={16} />
        </button>
        <div className="zoom-divider" />
        <button
          type="button"
          className="zoom-btn"
          onClick={onResetView}
          title="适配全图 (0)"
          aria-label="适配全图"
        >
          <Maximize2 size={15} />
        </button>
      </div>
    </div>
  );
};
