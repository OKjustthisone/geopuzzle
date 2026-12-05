import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Compass, Play } from 'lucide-react';
import { BottomControls } from './components/BottomControls';
import { CountryInfoPanel } from './components/CountryInfoPanel';
import { CountrySidebar } from './components/CountrySidebar';
import { HistoryModal } from './components/HistoryModal';
import { MapCanvas, type CameraRequest } from './components/MapCanvas';
import { TopRightHud } from './components/TopRightHud';
import { VictoryModal } from './components/VictoryModal';
import { createScatteredState, formatLatLon, getWorldMapDataset } from './data/worldMap';
import {
  PUZZLE_MODES,
  type GameHistoryRecord,
  type PieceRuntimeState,
  type PuzzleModeType,
  type ViewportTransform,
} from './types/puzzle';
import {
  createHistoryRecord,
  loadHistoryRecords,
  saveHistoryRecords,
} from './utils/history';
import {
  playHintSound,
  playSelectSound,
  playSnapSound,
  playVictorySound,
} from './utils/sound';

const CURRENT_MODE: PuzzleModeType = 'world-map';
const STORAGE_KEY = 'world-geo-puzzle-state-v3';

interface SavedGameData {
  pieces: Record<string, PieceRuntimeState>;
  hintsUsed: number;
  elapsedSeconds: number;
  completionRecorded?: boolean;
}

function loadSavedState(pieceIds: string[]): SavedGameData | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedGameData;
    if (!parsed || typeof parsed !== 'object' || !parsed.pieces) return null;
    if (Object.keys(parsed.pieces).length !== pieceIds.length) return null;
    for (const id of pieceIds) {
      const entry = parsed.pieces[id];
      if (
        !entry ||
        typeof entry.dx !== 'number' ||
        typeof entry.dy !== 'number' ||
        typeof entry.placed !== 'boolean'
      ) {
        return null;
      }
    }
    return {
      pieces: parsed.pieces,
      hintsUsed: typeof parsed.hintsUsed === 'number' ? parsed.hintsUsed : 0,
      elapsedSeconds: typeof parsed.elapsedSeconds === 'number' ? parsed.elapsedSeconds : 0,
      completionRecorded: Boolean(parsed.completionRecorded),
    };
  } catch {
    return null;
  }
}

function computeFitViewport(
  containerW: number,
  containerH: number,
  mapW: number,
  mapH: number,
): ViewportTransform {
  // Leave comfortable margin for outer lat/lon axis labels and top/bottom HUD pills
  const padX = 52;
  const padTop = 78;
  const padBottom = 72;
  const availW = Math.max(200, containerW - padX * 2);
  const availH = Math.max(200, containerH - padTop - padBottom);
  const scale = Math.min(availW / mapW, availH / mapH);
  const clampedScale = Math.max(0.65, Math.min(2.2, scale));
  return {
    scale: clampedScale,
    x: (containerW - mapW * clampedScale) / 2,
    y: padTop + (availH - mapH * clampedScale) / 2,
  };
}

export function App() {
  const dataset = useMemo(() => getWorldMapDataset(), []);
  const piecesById = useMemo(() => {
    const map = new Map(dataset.pieces.map((p) => [p.id, p]));
    return map;
  }, [dataset.pieces]);

  const initialSave = useMemo(
    () => loadSavedState(dataset.pieces.map((p) => p.id)),
    [dataset.pieces],
  );

  const [pieceStates, setPieceStates] = useState<Record<string, PieceRuntimeState>>(
    () => initialSave?.pieces ?? createScatteredState(dataset.pieces, 20261203),
  );
  const [hintsUsed, setHintsUsed] = useState<number>(() => initialSave?.hintsUsed ?? 0);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(
    () => initialSave?.elapsedSeconds ?? 0,
  );
  const [completionRecorded, setCompletionRecorded] = useState<boolean>(
    () => initialSave?.completionRecorded ?? false,
  );
  const [timerPaused, setTimerPaused] = useState(false);

  const [historyRecords, setHistoryRecords] = useState<GameHistoryRecord[]>(() =>
    loadHistoryRecords(),
  );
  const [historyOpen, setHistoryOpen] = useState(false);

  const [selectedPieceId, setSelectedPieceId] = useState<string | null>(null);
  const [inspectedPieceId, setInspectedPieceId] = useState<string | null>(null);
  const [hintPieceId, setHintPieceId] = useState<string | null>(null);
  const [recentSnappedId, setRecentSnappedId] = useState<string | null>(null);
  const [pulsePieceId, setPulsePieceId] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const [showBaseOutlines, setShowBaseOutlines] = useState(true);
  const [showMicroMarkers, setShowMicroMarkers] = useState(true);
  const [showHoverTooltip, setShowHoverTooltip] = useState(true);
  const [muted, setMuted] = useState(false);
  const [cursorGeo, setCursorGeo] = useState<{ lat: number; lon: number } | null>(null);

  const [toast, setToast] = useState<{
    id: number;
    message: string;
    tone: 'info' | 'success' | 'warn';
  } | null>(null);
  const [showVictory, setShowVictory] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const [containerSize, setContainerSize] = useState({ width: 1000, height: 700 });
  const hasFittedOnceRef = useRef(false);
  const [viewport, setViewport] = useState<ViewportTransform>({ x: 0, y: 0, scale: 1 });
  const [cameraRequest, setCameraRequest] = useState<CameraRequest | null>(null);

  const hintTimerRef = useRef<number | null>(null);
  const snapTimerRef = useRef<number | null>(null);
  const pulseTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Refs to read latest values safely inside callbacks
  const elapsedRef = useRef(elapsedSeconds);
  const hintsRef = useRef(hintsUsed);
  useEffect(() => {
    elapsedRef.current = elapsedSeconds;
  }, [elapsedSeconds]);
  useEffect(() => {
    hintsRef.current = hintsUsed;
  }, [hintsUsed]);

  const showToast = useCallback((message: string, tone: 'info' | 'success' | 'warn' = 'info') => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ id: Date.now(), message, tone });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3200);
  }, []);

  const totalCount = dataset.pieces.length;
  const placedCount = useMemo(() => {
    let count = 0;
    for (const p of dataset.pieces) {
      if (pieceStates[p.id]?.placed) count++;
    }
    return count;
  }, [dataset.pieces, pieceStates]);

  const isCompleted = placedCount === totalCount && totalCount > 0;

  // Live timer (pauses automatically when completed, manually paused, modal open, or tab hidden)
  useEffect(() => {
    if (isCompleted || timerPaused || historyOpen || confirmResetOpen) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        setElapsedSeconds((s) => s + 1);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [isCompleted, timerPaused, historyOpen, confirmResetOpen]);

  // Persist current game progress
  useEffect(() => {
    try {
      const payload: SavedGameData = {
        pieces: pieceStates,
        hintsUsed,
        elapsedSeconds,
        completionRecorded,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota issues
    }
  }, [pieceStates, hintsUsed, elapsedSeconds, completionRecorded]);

  // Persist history records
  useEffect(() => {
    saveHistoryRecords(historyRecords);
  }, [historyRecords]);

  const appendHistory = useCallback(
    (params: {
      placed: number;
      total: number;
      duration: number;
      hints: number;
      completed: boolean;
    }) => {
      const record = createHistoryRecord({
        modeType: CURRENT_MODE,
        durationSeconds: params.duration,
        placedCount: params.placed,
        totalCount: params.total,
        hintsUsed: params.hints,
        completed: params.completed,
      });
      setHistoryRecords((prev) => [record, ...prev]);
      return record;
    },
    [],
  );

  // Fit viewport once container dimensions are measured
  const handleContainerSizeChange = useCallback(
    (size: { width: number; height: number }) => {
      setContainerSize(size);
      if (!hasFittedOnceRef.current) {
        hasFittedOnceRef.current = true;
        setViewport(computeFitViewport(size.width, size.height, dataset.width, dataset.height));
      }
    },
    [dataset.width, dataset.height],
  );

  const handleResetView = useCallback(() => {
    setViewport(
      computeFitViewport(containerSize.width, containerSize.height, dataset.width, dataset.height),
    );
  }, [containerSize.width, containerSize.height, dataset.width, dataset.height]);

  const zoomAtCenter = useCallback(
    (factor: number) => {
      setViewport((prev) => {
        const nextScale = Math.min(45, Math.max(0.65, prev.scale * factor));
        const ratio = nextScale / prev.scale;
        const cx = containerSize.width / 2;
        const cy = containerSize.height / 2;
        return {
          scale: nextScale,
          x: cx - (cx - prev.x) * ratio,
          y: cy - (cy - prev.y) * ratio,
        };
      });
    },
    [containerSize.width, containerSize.height],
  );

  const triggerLocatePulse = useCallback((pieceId: string) => {
    if (pulseTimerRef.current) window.clearTimeout(pulseTimerRef.current);
    setPulsePieceId(pieceId);
    pulseTimerRef.current = window.setTimeout(() => {
      setPulsePieceId(null);
    }, 1800);
  }, []);

  const handleSelectPiece = useCallback(
    (pieceId: string | null) => {
      setSelectedPieceId(pieceId);
      if (pieceId) {
        playSelectSound(muted);
      }
      if (hintPieceId && pieceId !== hintPieceId) {
        setHintPieceId(null);
        if (hintTimerRef.current) window.clearTimeout(hintTimerRef.current);
      }
    },
    [muted, hintPieceId],
  );

  const handleInspectPlacedPiece = useCallback(
    (pieceId: string) => {
      const piece = piecesById.get(pieceId);
      const st = pieceStates[pieceId];
      if (!piece || !st?.placed) return;
      setSelectedPieceId(null);
      setInspectedPieceId(pieceId);
      playSelectSound(muted);
    },
    [piecesById, pieceStates, muted],
  );

  const handleLocatePlaced = useCallback(
    (pieceId: string) => {
      const piece = piecesById.get(pieceId);
      if (!piece) return;
      setCameraRequest({
        id: Date.now(),
        target: piece.mainCentroid,
        minScale: piece.isMicro ? 5 : 1.5,
      });
    },
    [piecesById],
  );

  const handleSelectFromList = useCallback(
    (pieceId: string) => {
      const piece = piecesById.get(pieceId);
      const st = pieceStates[pieceId];
      if (!piece || !st) return;

      if (st.placed) {
        setSelectedPieceId(null);
        setInspectedPieceId(pieceId);
        playSelectSound(muted);
        setCameraRequest({
          id: Date.now(),
          target: piece.mainCentroid,
          minScale: piece.isMicro ? 5 : undefined,
          onlyIfOutside: !piece.isMicro,
        });
      } else {
        setSelectedPieceId(pieceId);
        playSelectSound(muted);
        if (hintPieceId && hintPieceId !== pieceId) {
          setHintPieceId(null);
          if (hintTimerRef.current) window.clearTimeout(hintTimerRef.current);
        }
        const currentPos = {
          x: piece.mainCentroid.x + st.dx,
          y: piece.mainCentroid.y + st.dy,
        };
        setCameraRequest({
          id: Date.now(),
          target: currentPos,
          minScale: piece.isMicro ? 2.2 : undefined,
          onlyIfOutside: !piece.isMicro,
        });
        triggerLocatePulse(pieceId);
      }
    },
    [piecesById, pieceStates, muted, hintPieceId, triggerLocatePulse],
  );

  const handleLocateSelected = useCallback(() => {
    if (!selectedPieceId) return;
    const piece = piecesById.get(selectedPieceId);
    const st = pieceStates[selectedPieceId];
    if (!piece || !st || st.placed) return;
    setCameraRequest({
      id: Date.now(),
      target: {
        x: piece.mainCentroid.x + st.dx,
        y: piece.mainCentroid.y + st.dy,
      },
      minScale: piece.isMicro ? 2.2 : undefined,
    });
    triggerLocatePulse(selectedPieceId);
  }, [selectedPieceId, piecesById, pieceStates, triggerLocatePulse]);

  const handleMovePiece = useCallback((pieceId: string, dx: number, dy: number) => {
    setPieceStates((prev) => {
      const existing = prev[pieceId];
      if (!existing || existing.placed) return prev;
      return {
        ...prev,
        [pieceId]: { ...existing, dx, dy },
      };
    });
  }, []);

  const handleSnapPiece = useCallback(
    (pieceId: string) => {
      const piece = piecesById.get(pieceId);
      if (!piece) return;

      let justFinishedAll = false;
      setPieceStates((prev) => {
        const existing = prev[pieceId];
        if (!existing || existing.placed) return prev;
        const next: Record<string, PieceRuntimeState> = {
          ...prev,
          [pieceId]: {
            ...existing,
            dx: 0,
            dy: 0,
            placed: true,
            placedAt: Date.now(),
          },
        };
        const newPlaced = Object.values(next).filter((s) => s.placed).length;
        if (newPlaced === dataset.pieces.length) {
          justFinishedAll = true;
        }
        return next;
      });

      if (justFinishedAll && !completionRecorded) {
        setCompletionRecorded(true);
        appendHistory({
          placed: dataset.pieces.length,
          total: dataset.pieces.length,
          duration: elapsedRef.current,
          hints: hintsRef.current,
          completed: true,
        });
        window.setTimeout(() => {
          playVictorySound(muted);
          setShowVictory(true);
        }, 350);
      }

      playSnapSound(muted);
      setSelectedPieceId((cur) => (cur === pieceId ? null : cur));
      setHintPieceId((cur) => (cur === pieceId ? null : cur));

      if (snapTimerRef.current) window.clearTimeout(snapTimerRef.current);
      setRecentSnappedId(pieceId);
      snapTimerRef.current = window.setTimeout(() => {
        setRecentSnappedId(null);
      }, 900);

      showToast(`已成功还原：${piece.nameZh}`, 'success');
    },
    [piecesById, dataset.pieces.length, completionRecorded, appendHistory, muted, showToast],
  );

  const handleTriggerHint = useCallback(() => {
    if (!selectedPieceId) {
      showToast('请先选中一个未还原的浅红小块（点击地图或左侧列表），再点击“？”求助', 'warn');
      return;
    }
    const piece = piecesById.get(selectedPieceId);
    const st = pieceStates[selectedPieceId];
    if (!piece || !st || st.placed) {
      showToast('请先选中一个未还原的浅红小块，再点击“？”求助', 'warn');
      return;
    }

    if (hintTimerRef.current) window.clearTimeout(hintTimerRef.current);
    setHintPieceId(piece.id);
    setHintsUsed((c) => c + 1);
    playHintSound(muted);

    setCameraRequest({
      id: Date.now(),
      target: piece.mainCentroid,
      onlyIfOutside: true,
    });

    showToast(`提示：「${piece.nameZh}」的正确位置正在地图上闪烁`, 'info');

    hintTimerRef.current = window.setTimeout(() => {
      setHintPieceId(null);
    }, 5500);
  }, [selectedPieceId, piecesById, pieceStates, muted, showToast]);

  const handleReshuffle = useCallback(() => {
    setPieceStates((prev) => createScatteredState(dataset.pieces, Date.now(), prev));
    setHintPieceId(null);
    showToast('已重新打散所有未还原的拼图小块', 'info');
  }, [dataset.pieces, showToast]);

  const performFullReset = useCallback(
    (saveCurrentToHistory = false) => {
      if (saveCurrentToHistory && placedCount > 0 && !completionRecorded) {
        appendHistory({
          placed: placedCount,
          total: totalCount,
          duration: elapsedRef.current,
          hints: hintsRef.current,
          completed: placedCount === totalCount,
        });
      }
      setPieceStates(createScatteredState(dataset.pieces, Date.now()));
      setSelectedPieceId(null);
      setInspectedPieceId(null);
      setHintPieceId(null);
      setRecentSnappedId(null);
      setHintsUsed(0);
      setElapsedSeconds(0);
      setCompletionRecorded(false);
      setTimerPaused(false);
      setShowVictory(false);
      setConfirmResetOpen(false);
      handleResetView();
      showToast(
        saveCurrentToHistory
          ? '已保存本次进度至历史记录，并开启新一轮挑战！'
          : '游戏已重置，开启新一轮世界拼图挑战！',
        'info',
      );
    },
    [
      placedCount,
      totalCount,
      completionRecorded,
      appendHistory,
      dataset.pieces,
      handleResetView,
      showToast,
    ],
  );

  const handleSnapshotCurrentToHistory = useCallback(() => {
    if (placedCount === 0 && elapsedSeconds === 0) return;
    appendHistory({
      placed: placedCount,
      total: totalCount,
      duration: elapsedSeconds,
      hints: hintsUsed,
      completed: isCompleted,
    });
    showToast('已将当前进度与用时记录到历史记录', 'success');
  }, [placedCount, totalCount, elapsedSeconds, hintsUsed, isCompleted, appendHistory, showToast]);

  const handleRequestReset = useCallback(() => {
    if (placedCount === 0 && elapsedSeconds < 10) {
      performFullReset(false);
    } else {
      setConfirmResetOpen(true);
    }
  }, [placedCount, elapsedSeconds, performFullReset]);

  const handleDeleteHistory = useCallback((id: string) => {
    setHistoryRecords((prev) => prev.filter((r) => r.id !== id));
  }, []);

  const handleClearHistory = useCallback(() => {
    setHistoryRecords([]);
    showToast('已清空所有历史记录', 'info');
  }, [showToast]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key === '?' || e.key === 'h' || e.key === 'H') {
        e.preventDefault();
        handleTriggerHint();
      } else if (e.key === 'Escape') {
        setSelectedPieceId(null);
        setInspectedPieceId(null);
        setHintPieceId(null);
        setConfirmResetOpen(false);
        setHistoryOpen(false);
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        zoomAtCenter(1.25);
      } else if (e.key === '-') {
        e.preventDefault();
        zoomAtCenter(1 / 1.25);
      } else if (e.key === '0') {
        e.preventDefault();
        handleResetView();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTriggerHint, zoomAtCenter, handleResetView]);

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      if (hintTimerRef.current) window.clearTimeout(hintTimerRef.current);
      if (snapTimerRef.current) window.clearTimeout(snapTimerRef.current);
      if (pulseTimerRef.current) window.clearTimeout(pulseTimerRef.current);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const selectedPiece = selectedPieceId ? piecesById.get(selectedPieceId) ?? null : null;
  const selectedIsPlaced = selectedPieceId ? Boolean(pieceStates[selectedPieceId]?.placed) : false;
  const inspectedPiece =
    inspectedPieceId && pieceStates[inspectedPieceId]?.placed
      ? piecesById.get(inspectedPieceId) ?? null
      : null;
  const inspectedCenterCoord = useMemo(
    () =>
      inspectedPiece
        ? dataset.invertPoint(inspectedPiece.mainCentroid.x, inspectedPiece.mainCentroid.y)
        : null,
    [inspectedPiece, dataset],
  );
  const formattedGeo = cursorGeo ? formatLatLon(cursorGeo.lat, cursorGeo.lon) : null;

  return (
    <div className="app-shell">
      <CountrySidebar
        pieces={dataset.pieces}
        pieceStates={pieceStates}
        selectedPieceId={selectedPieceId}
        inspectedPieceId={inspectedPiece?.id ?? null}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        onSelectFromList={handleSelectFromList}
        placedCount={placedCount}
        totalCount={totalCount}
      />

      <main className="map-stage">
        <MapCanvas
          dataset={dataset}
          pieceStates={pieceStates}
          selectedPieceId={selectedPieceId}
          inspectedPieceId={inspectedPiece?.id ?? null}
          hintPieceId={hintPieceId}
          recentSnappedId={recentSnappedId}
          pulsePieceId={pulsePieceId}
          showBaseOutlines={showBaseOutlines}
          showMicroMarkers={showMicroMarkers}
          showHoverTooltip={showHoverTooltip}
          cameraRequest={cameraRequest}
          viewport={viewport}
          onViewportChange={setViewport}
          onContainerSizeChange={handleContainerSizeChange}
          onSelectPiece={handleSelectPiece}
          onInspectPlacedPiece={handleInspectPlacedPiece}
          onMovePiece={handleMovePiece}
          onSnapPiece={handleSnapPiece}
          onCursorGeoChange={setCursorGeo}
        />

        {/* Pause Curtain Overlay */}
        {timerPaused && !isCompleted && (
          <div className="pause-overlay">
            <div className="pause-card">
              <h3>计时已暂停</h3>
              <p>随时可以继续你的世界地理拼图挑战</p>
              <button
                type="button"
                className="victory-btn-primary"
                onClick={() => setTimerPaused(false)}
              >
                <Play size={16} />
                继续拼图
              </button>
            </div>
          </div>
        )}

        {/* Top-Right HUD with Timer, History, Selected Piece & prominent '?' Help Button */}
        <TopRightHud
          selectedPiece={selectedPiece}
          selectedIsPlaced={selectedIsPlaced}
          hintActive={Boolean(hintPieceId)}
          muted={muted}
          elapsedSeconds={elapsedSeconds}
          timerPaused={timerPaused}
          isCompleted={isCompleted}
          historyCount={historyRecords.length}
          onToggleTimerPause={() => setTimerPaused((p) => !p)}
          onOpenHistory={() => setHistoryOpen(true)}
          onTriggerHint={handleTriggerHint}
          onLocateSelected={handleLocateSelected}
          onToggleMute={() => setMuted((m) => !m)}
          onReshuffle={handleReshuffle}
          onResetGame={handleRequestReset}
        />

        {/* Bottom-Right Map & Zoom Controls */}
        <BottomControls
          scale={viewport.scale}
          showBaseOutlines={showBaseOutlines}
          showMicroMarkers={showMicroMarkers}
          showHoverTooltip={showHoverTooltip}
          onZoomIn={() => zoomAtCenter(1.3)}
          onZoomOut={() => zoomAtCenter(1 / 1.3)}
          onResetView={handleResetView}
          onToggleBaseOutlines={() => setShowBaseOutlines((v) => !v)}
          onToggleMicroMarkers={() => setShowMicroMarkers((v) => !v)}
          onToggleHoverTooltip={() => setShowHoverTooltip((v) => !v)}
        />

        {/* Bottom-Left Live Lat/Lon Coordinate Readout + Usage Tip */}
        <div className="bottom-left-bar">
          <div className="geo-coord-badge" title="当前指针所在经纬度（墨卡托投影）">
            <Compass size={14} className="geo-coord-icon" />
            {formattedGeo ? (
              <span className="geo-coord-text">
                纬度 <strong>{formattedGeo.latText}</strong> · 经度{' '}
                <strong>{formattedGeo.lonText}</strong>
              </span>
            ) : (
              <span className="geo-coord-text is-muted">移动鼠标查看经纬度</span>
            )}
          </div>
          {containerSize.width >= 900 && (
            <div className="bottom-left-tip">
              滚轮缩放 · 拖拽海域平移 · 接近目标自动吸附
            </div>
          )}
        </div>

        {/* Floating Toast Notification */}
        {toast && (
          <div key={toast.id} className={`game-toast tone-${toast.tone}`} role="status">
            {toast.message}
          </div>
        )}
      </main>

      {/* Right-Side Wikipedia Country Intro Panel (for clicked placed countries) */}
      {inspectedPiece && (
        <CountryInfoPanel
          piece={inspectedPiece}
          centerCoord={inspectedCenterCoord}
          onLocateOnMap={handleLocatePlaced}
          onClose={() => setInspectedPieceId(null)}
        />
      )}

      {/* History Modal */}
      {historyOpen && (
        <HistoryModal
          records={historyRecords}
          canSnapshotCurrent={placedCount > 0 && !completionRecorded}
          onSnapshotCurrent={handleSnapshotCurrentToHistory}
          onDeleteRecord={handleDeleteHistory}
          onClearAll={handleClearHistory}
          onClose={() => setHistoryOpen(false)}
        />
      )}

      {/* Reset Confirmation Modal */}
      {confirmResetOpen && (
        <div className="victory-overlay" role="dialog" aria-modal="true">
          <div className="confirm-card">
            <h3 className="confirm-title">确认重新开始？</h3>
            <p className="confirm-desc">
              当前已还原 <strong>{placedCount} / {totalCount}</strong> 个国家和地区，重置将清空当前进度并重置计时器。
            </p>
            <div className="victory-actions confirm-actions-wrap">
              <button
                type="button"
                className="victory-btn-secondary"
                onClick={() => setConfirmResetOpen(false)}
              >
                取消
              </button>
              {placedCount > 0 && !completionRecorded && (
                <button
                  type="button"
                  className="victory-btn-primary"
                  onClick={() => performFullReset(true)}
                >
                  保存记录并重开
                </button>
              )}
              <button
                type="button"
                className="victory-btn-danger"
                onClick={() => performFullReset(false)}
              >
                直接重置
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Victory Celebration Modal */}
      {showVictory && (
        <VictoryModal
          modeLabel={PUZZLE_MODES[CURRENT_MODE].label}
          totalCount={totalCount}
          elapsedSeconds={elapsedSeconds}
          hintsUsed={hintsUsed}
          onViewHistory={() => {
            setShowVictory(false);
            setHistoryOpen(true);
          }}
          onPlayAgain={() => performFullReset(false)}
          onClose={() => setShowVictory(false)}
        />
      )}
    </div>
  );
}

export default App;
