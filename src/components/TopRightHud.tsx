import React from 'react';
import {
  Crosshair,
  RotateCcw,
  Shuffle,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { PuzzlePieceData } from '../types/puzzle';

interface TopRightHudProps {
  selectedPiece: PuzzlePieceData | null;
  selectedIsPlaced: boolean;
  hintActive: boolean;
  muted: boolean;
  onTriggerHint: () => void;
  onLocateSelected: () => void;
  onToggleMute: () => void;
  onReshuffle: () => void;
  onResetGame: () => void;
}

export const TopRightHud: React.FC<TopRightHudProps> = ({
  selectedPiece,
  selectedIsPlaced,
  hintActive,
  muted,
  onTriggerHint,
  onLocateSelected,
  onToggleMute,
  onReshuffle,
  onResetGame,
}) => {
  const canHint = Boolean(selectedPiece && !selectedIsPlaced);

  return (
    <div className="top-right-hud">
      {/* Selected Piece Status Pill */}
      <div className={`selected-pill ${canHint ? 'has-selection' : ''}`}>
        {selectedPiece && !selectedIsPlaced ? (
          <>
            <span className="selected-pill-dot" />
            <div className="selected-pill-text">
              <span className="selected-pill-zh">{selectedPiece.nameZh}</span>
              <span className="selected-pill-en">{selectedPiece.nameEn}</span>
            </div>
            <button
              type="button"
              className="selected-pill-locate"
              onClick={onLocateSelected}
              title="定位当前选中的拼图块"
              aria-label="定位当前选中的拼图块"
            >
              <Crosshair size={15} />
            </button>
          </>
        ) : (
          <span className="selected-pill-placeholder">点击浅红拼图块拖拽还原</span>
        )}
      </div>

      {/* Compact Utility Actions */}
      <div className="hud-actions-group">
        <button
          type="button"
          className="hud-icon-btn"
          onClick={onToggleMute}
          title={muted ? '开启音效' : '静音'}
          aria-label={muted ? '开启音效' : '静音'}
        >
          {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
        </button>
        <button
          type="button"
          className="hud-icon-btn"
          onClick={onReshuffle}
          title="重新打散未还原小块"
          aria-label="重新打散未还原小块"
        >
          <Shuffle size={17} />
        </button>
        <button
          type="button"
          className="hud-icon-btn"
          onClick={onResetGame}
          title="重新开始"
          aria-label="重新开始"
        >
          <RotateCcw size={17} />
        </button>
      </div>

      {/* Prominent '?' Help Button at the very Top-Right Corner */}
      <button
        type="button"
        className={`help-question-btn ${canHint ? 'is-ready' : ''} ${hintActive ? 'is-flashing' : ''}`}
        onClick={onTriggerHint}
        title={
          canHint
            ? `求助：闪烁显示「${selectedPiece?.nameZh}」的正确位置 (快捷键 H / ?)`
            : '求助：请先选中一个未还原的浅红小块，再点击“？”闪烁提示正确位置'
        }
        aria-label="求助：显示选中拼图块的正确位置"
      >
        <span className="help-question-mark">?</span>
      </button>
    </div>
  );
};
