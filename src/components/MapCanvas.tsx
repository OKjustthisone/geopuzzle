import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  PieceRuntimeState,
  Point2D,
  PuzzlePieceData,
  ViewportTransform,
  WorldMapDataset,
} from '../types/puzzle';
import { WorldMapGraticule } from './WorldMapGraticule';

export interface CameraRequest {
  id: number;
  target: Point2D;
  minScale?: number;
  onlyIfOutside?: boolean;
}

interface MapCanvasProps {
  dataset: WorldMapDataset;
  pieceStates: Record<string, PieceRuntimeState>;
  selectedPieceId: string | null;
  inspectedPieceId: string | null;
  hintPieceId: string | null;
  recentSnappedId: string | null;
  pulsePieceId: string | null;
  showBaseOutlines: boolean;
  showMicroMarkers: boolean;
  showHoverTooltip: boolean;
  cameraRequest: CameraRequest | null;
  viewport: ViewportTransform;
  onViewportChange: (next: ViewportTransform) => void;
  onContainerSizeChange: (size: { width: number; height: number }) => void;
  onSelectPiece: (pieceId: string | null) => void;
  onInspectPlacedPiece: (pieceId: string) => void;
  onMovePiece: (pieceId: string, dx: number, dy: number) => void;
  onSnapPiece: (pieceId: string) => void;
  onCursorGeoChange?: (coord: { lat: number; lon: number } | null) => void;
}

interface DragSession {
  mode: 'pan' | 'piece';
  pointerId: number;
  startClientX: number;
  startClientY: number;
  // For pan
  startViewX: number;
  startViewY: number;
  clickedPlacedPieceId?: string;
  clickedEmptyOcean?: boolean;
  // For piece drag
  pieceId?: string;
  startDx?: number;
  startDy?: number;
  currentDx?: number;
  currentDy?: number;
  moved?: boolean;
}

const MIN_SCALE = 0.65;
const MAX_SCALE = 45;

/** Static base map target outlines layer (memoized so it never re-renders during drag/select). */
const BaseOutlinesLayer = memo(function BaseOutlinesLayer({
  pieces,
  visible,
}: {
  pieces: PuzzlePieceData[];
  visible: boolean;
}) {
  if (!visible) return null;
  return (
    <g className="map-base-outlines" pointerEvents="none">
      {pieces.map((p) => (
        <path key={p.id} d={p.pathD} className="base-outline-path" />
      ))}
    </g>
  );
});

/** Static placed green pieces layer. */
const PlacedPiecesLayer = memo(function PlacedPiecesLayer({
  pieces,
  pieceStates,
  showMicroMarkers,
  scale,
  recentSnappedId,
  inspectedPieceId,
  onHover,
}: {
  pieces: PuzzlePieceData[];
  pieceStates: Record<string, PieceRuntimeState>;
  showMicroMarkers: boolean;
  scale: number;
  recentSnappedId: string | null;
  inspectedPieceId: string | null;
  onHover: (piece: PuzzlePieceData | null, e?: React.PointerEvent) => void;
}) {
  const microRadius = Math.max(1.5, Math.min(4.2, 4.2 / scale));
  const showMicro = showMicroMarkers && scale < 9;

  return (
    <g className="map-placed-layer">
      {pieces.map((p) => {
        const st = pieceStates[p.id];
        if (!st?.placed) return null;
        const isJustSnapped = p.id === recentSnappedId;
        const isInspected = p.id === inspectedPieceId;
        return (
          <g
            key={p.id}
            data-placed-piece-id={p.id}
            className={`placed-piece-group ${isJustSnapped ? 'just-snapped' : ''} ${isInspected ? 'is-inspected' : ''}`}
            onPointerEnter={(e) => onHover(p, e)}
            onPointerMove={(e) => onHover(p, e)}
            onPointerLeave={() => onHover(null)}
          >
            <path d={p.pathD} className="placed-piece-path" />
            {showMicro && p.isMicro && (
              <circle
                cx={p.mainCentroid.x}
                cy={p.mainCentroid.y}
                r={microRadius}
                className="placed-micro-dot"
              />
            )}
          </g>
        );
      })}
    </g>
  );
});

export const MapCanvas: React.FC<MapCanvasProps> = ({
  dataset,
  pieceStates,
  selectedPieceId,
  inspectedPieceId,
  hintPieceId,
  recentSnappedId,
  pulsePieceId,
  showBaseOutlines,
  showMicroMarkers,
  showHoverTooltip,
  cameraRequest,
  viewport,
  onViewportChange,
  onContainerSizeChange,
  onSelectPiece,
  onInspectPlacedPiece,
  onMovePiece,
  onSnapPiece,
  onCursorGeoChange,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const activePieceGroupRef = useRef<SVGGElement | null>(null);
  const dragRef = useRef<DragSession | null>(null);
  const lastGeoKeyRef = useRef<string>('');
  const [containerSize, setContainerSize] = useState({ width: 1000, height: 700 });
  const [draggingPieceId, setDraggingPieceId] = useState<string | null>(null);
  const [isNearSnap, setIsNearSnap] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [hoverInfo, setHoverInfo] = useState<{
    piece: PuzzlePieceData;
    placed: boolean;
    x: number;
    y: number;
  } | null>(null);

  const piecesById = useMemo(() => {
    const map = new Map<string, PuzzlePieceData>();
    for (const p of dataset.pieces) {
      map.set(p.id, p);
    }
    return map;
  }, [dataset.pieces]);

  // Observe container resize
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const next = { width: Math.max(300, rect.width), height: Math.max(300, rect.height) };
      setContainerSize(next);
      onContainerSizeChange(next);
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [onContainerSizeChange]);

  // Handle imperative camera focus requests (from sidebar clicks or '?' hint button)
  useEffect(() => {
    if (!cameraRequest) return;
    const { target, minScale, onlyIfOutside } = cameraRequest;
    const { width, height } = containerSize;

    const screenX = target.x * viewport.scale + viewport.x;
    const screenY = target.y * viewport.scale + viewport.y;
    const pad = 72;
    const isInside =
      screenX >= pad &&
      screenX <= width - pad &&
      screenY >= pad &&
      screenY <= height - pad;

    if (onlyIfOutside && isInside && (!minScale || viewport.scale >= minScale)) {
      return;
    }

    const nextScale = minScale
      ? Math.min(MAX_SCALE, Math.max(viewport.scale, minScale))
      : viewport.scale;

    const nextX = width / 2 - target.x * nextScale;
    const nextY = height / 2 - target.y * nextScale;

    onViewportChange({
      x: nextX,
      y: nextY,
      scale: nextScale,
    });
    // Only run when cameraRequest id changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraRequest?.id]);

  // Wheel zoom centered at cursor
  const handleWheel = useCallback(
    (e: React.WheelEvent<SVGSVGElement>) => {
      e.preventDefault();
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const pointerX = e.clientX - rect.left;
      const pointerY = e.clientY - rect.top;

      const zoomFactor = e.deltaY < 0 ? 1.16 : 1 / 1.16;
      const nextScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, viewport.scale * zoomFactor));
      const ratio = nextScale / viewport.scale;

      onViewportChange({
        scale: nextScale,
        x: pointerX - (pointerX - viewport.x) * ratio,
        y: pointerY - (pointerY - viewport.y) * ratio,
      });
    },
    [viewport, onViewportChange],
  );

  // Snap threshold in map coordinates (scales cleanly with zoom so it always feels like ~26px on screen)
  const getSnapThreshold = useCallback((scale: number) => {
    return Math.min(32, Math.max(1.6, 26 / scale));
  }, []);

  const handlePiecePointerDown = useCallback(
    (piece: PuzzlePieceData, e: React.PointerEvent<SVGElement>) => {
      if (e.button !== 0) return;
      const st = pieceStates[piece.id];
      if (!st || st.placed) return;

      e.stopPropagation();
      setHoverInfo(null);
      onSelectPiece(piece.id);

      const svg = (e.currentTarget.ownerSVGElement ?? e.currentTarget) as SVGSVGElement;
      try {
        svg.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture unavailable
      }

      dragRef.current = {
        mode: 'piece',
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startViewX: viewport.x,
        startViewY: viewport.y,
        pieceId: piece.id,
        startDx: st.dx,
        startDy: st.dy,
        currentDx: st.dx,
        currentDy: st.dy,
        moved: false,
      };

      setDraggingPieceId(piece.id);
      const dist = Math.hypot(st.dx, st.dy);
      setIsNearSnap(dist <= getSnapThreshold(viewport.scale));
    },
    [pieceStates, viewport.x, viewport.y, viewport.scale, onSelectPiece, getSnapThreshold],
  );

  const handleSvgPointerDown = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (e.button !== 0 && e.button !== 1) return;
      const targetEl = e.target as Element | null;
      const placedGroup = targetEl?.closest?.('[data-placed-piece-id]');
      const clickedPlacedPieceId =
        e.button === 0 ? placedGroup?.getAttribute('data-placed-piece-id') ?? undefined : undefined;
      const clickedEmptyOcean =
        !clickedPlacedPieceId &&
        (targetEl === e.currentTarget || Boolean(targetEl?.classList.contains('ocean-board')));

      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      dragRef.current = {
        mode: 'pan',
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startViewX: viewport.x,
        startViewY: viewport.y,
        clickedPlacedPieceId,
        clickedEmptyOcean,
        moved: false,
      };
      setIsPanning(true);
    },
    [viewport.x, viewport.y],
  );

  const handleSvgPointerMove = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      // Update live geographic latitude/longitude readout for cursor position
      if (onCursorGeoChange && containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const mapX = (e.clientX - rect.left - viewport.x) / viewport.scale;
        const mapY = (e.clientY - rect.top - viewport.y) / viewport.scale;
        const geo = dataset.invertPoint(mapX, mapY);
        const key = geo ? `${geo.lat.toFixed(1)},${geo.lon.toFixed(1)}` : 'none';
        if (key !== lastGeoKeyRef.current) {
          lastGeoKeyRef.current = key;
          onCursorGeoChange(geo);
        }
      }

      const session = dragRef.current;
      if (!session || session.pointerId !== e.pointerId) return;

      const deltaScreenX = e.clientX - session.startClientX;
      const deltaScreenY = e.clientY - session.startClientY;

      if (!session.moved && Math.hypot(deltaScreenX, deltaScreenY) > 3) {
        session.moved = true;
      }

      if (session.mode === 'pan') {
        onViewportChange({
          ...viewport,
          x: session.startViewX + deltaScreenX,
          y: session.startViewY + deltaScreenY,
        });
        return;
      }

      if (session.mode === 'piece' && session.pieceId != null) {
        const nextDx = (session.startDx ?? 0) + deltaScreenX / viewport.scale;
        const nextDy = (session.startDy ?? 0) + deltaScreenY / viewport.scale;
        session.currentDx = nextDx;
        session.currentDy = nextDy;

        // Direct DOM transform for silky-smooth 60-120fps drag without re-rendering all 241 polygons
        if (activePieceGroupRef.current) {
          activePieceGroupRef.current.setAttribute('transform', `translate(${nextDx}, ${nextDy})`);
        }

        const dist = Math.hypot(nextDx, nextDy);
        const near = dist <= getSnapThreshold(viewport.scale);
        setIsNearSnap((prev) => (prev === near ? prev : near));
      }
    },
    [viewport, onViewportChange, getSnapThreshold, onCursorGeoChange, dataset],
  );

  const finishDragSession = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      const session = dragRef.current;
      if (!session || session.pointerId !== e.pointerId) return;
      dragRef.current = null;

      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }

      if (session.mode === 'pan') {
        setIsPanning(false);
        if (!session.moved) {
          if (session.clickedPlacedPieceId) {
            onInspectPlacedPiece(session.clickedPlacedPieceId);
          } else if (session.clickedEmptyOcean) {
            onSelectPiece(null);
          }
        }
        return;
      }

      if (session.mode === 'piece' && session.pieceId) {
        const pieceId = session.pieceId;
        const finalDx = session.currentDx ?? session.startDx ?? 0;
        const finalDy = session.currentDy ?? session.startDy ?? 0;

        setDraggingPieceId(null);
        setIsNearSnap(false);

        if (session.moved) {
          const dist = Math.hypot(finalDx, finalDy);
          if (dist <= getSnapThreshold(viewport.scale)) {
            onSnapPiece(pieceId);
          } else {
            onMovePiece(pieceId, Math.round(finalDx * 10) / 10, Math.round(finalDy * 10) / 10);
          }
        }
      }
    },
    [viewport.scale, getSnapThreshold, onSnapPiece, onMovePiece, onSelectPiece, onInspectPlacedPiece],
  );

  const handleHoverPiece = useCallback(
    (piece: PuzzlePieceData | null, placed: boolean, e?: React.PointerEvent) => {
      // Hover toggle applies only to unplaced pieces; placed (restored) pieces ALWAYS show country name on hover
      if ((!placed && !showHoverTooltip) || !piece || !e || draggingPieceId || isPanning) {
        setHoverInfo(null);
        return;
      }
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      setHoverInfo({
        piece,
        placed,
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      });
    },
    [showHoverTooltip, draggingPieceId, isPanning],
  );

  const handlePlacedHover = useCallback(
    (piece: PuzzlePieceData | null, e?: React.PointerEvent) => {
      handleHoverPiece(piece, true, e);
    },
    [handleHoverPiece],
  );

  const selectedPiece = selectedPieceId ? piecesById.get(selectedPieceId) ?? null : null;
  const selectedState = selectedPieceId ? pieceStates[selectedPieceId] ?? null : null;
  const isSelectedUnplaced = Boolean(selectedPiece && selectedState && !selectedState.placed);

  const hintPiece = hintPieceId ? piecesById.get(hintPieceId) ?? null : null;
  const recentSnappedPiece = recentSnappedId ? piecesById.get(recentSnappedId) ?? null : null;

  const microRadiusUnplaced = Math.max(2.0, Math.min(5.2, 5.2 / viewport.scale));
  const showMicroUnplaced = showMicroMarkers && viewport.scale < 10;
  const beaconBaseR = Math.max(8, 22 / viewport.scale);

  return (
    <div
      ref={containerRef}
      className={`map-canvas-container ${isPanning ? 'is-panning' : ''} ${draggingPieceId ? 'is-dragging-piece' : ''}`}
    >
      <svg
        className="map-svg"
        width="100%"
        height="100%"
        onWheel={handleWheel}
        onPointerDown={handleSvgPointerDown}
        onPointerMove={handleSvgPointerMove}
        onPointerUp={finishDragSession}
        onPointerCancel={finishDragSession}
        onPointerLeave={() => {
          if (onCursorGeoChange && lastGeoKeyRef.current !== 'none') {
            lastGeoKeyRef.current = 'none';
            onCursorGeoChange(null);
          }
        }}
      >
        <defs>
          <linearGradient id="ocean-gradient" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#dfeef9" />
            <stop offset="50%" stopColor="#eaf4fb" />
            <stop offset="100%" stopColor="#d9ebf7" />
          </linearGradient>
          <filter id="selected-shadow" x="-30%" y="-30%" width="160%" height="160%">
            <feDropShadow dx="0" dy="3" stdDeviation="3.5" floodColor="#881337" floodOpacity="0.32" />
          </filter>
          <filter id="hint-glow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="3.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <g transform={`translate(${viewport.x}, ${viewport.y}) scale(${viewport.scale})`}>
          {/* Mercator Ocean Board */}
          <rect
            x={0}
            y={0}
            width={dataset.width}
            height={dataset.height}
            rx={12}
            fill="url(#ocean-gradient)"
            className="ocean-board"
          />

          {/* Reusable World Map Latitude & Longitude Graticule + Axis Labels */}
          <WorldMapGraticule
            width={dataset.width}
            height={dataset.height}
            geoGrid={dataset.geoGrid}
            scale={viewport.scale}
          />

          {/* Layer 1: Subtle target country borders */}
          <BaseOutlinesLayer pieces={dataset.pieces} visible={showBaseOutlines} />

          {/* Layer 2: Placed (restored) countries in GREEN */}
          <PlacedPiecesLayer
            pieces={dataset.pieces}
            pieceStates={pieceStates}
            showMicroMarkers={showMicroMarkers}
            scale={viewport.scale}
            recentSnappedId={recentSnappedId}
            inspectedPieceId={inspectedPieceId}
            onHover={handlePlacedHover}
          />

          {/* Snap confirmation ripple */}
          {recentSnappedPiece && (
            <g pointerEvents="none" className="snap-ripple-group">
              <circle
                cx={recentSnappedPiece.mainCentroid.x}
                cy={recentSnappedPiece.mainCentroid.y}
                r={Math.max(8, 20 / viewport.scale)}
                className="snap-ripple-circle"
              />
            </g>
          )}

          {/* Layer 3: Snap-ready magnetic preview slot when dragging near target */}
          {draggingPieceId && isNearSnap && selectedPiece && (
            <g pointerEvents="none" className="snap-preview-layer">
              <path d={selectedPiece.pathD} className="snap-preview-path" />
              {selectedPiece.isMicro && (
                <circle
                  cx={selectedPiece.mainCentroid.x}
                  cy={selectedPiece.mainCentroid.y}
                  r={Math.max(4, 10 / viewport.scale)}
                  className="snap-preview-ring"
                />
              )}
            </g>
          )}

          {/* Layer 4: Unplaced (unrestored) pieces in LIGHT RED (excluding active selected piece) */}
          <g className="map-unplaced-layer">
            {dataset.pieces.map((p) => {
              const st = pieceStates[p.id];
              if (!st || st.placed || p.id === selectedPieceId) return null;
              return (
                <g
                  key={p.id}
                  transform={`translate(${st.dx}, ${st.dy})`}
                  className="unplaced-piece-group"
                  onPointerDown={(e) => handlePiecePointerDown(p, e)}
                  onPointerEnter={(e) => handleHoverPiece(p, false, e)}
                  onPointerMove={(e) => handleHoverPiece(p, false, e)}
                  onPointerLeave={() => handleHoverPiece(null, false)}
                >
                  <path d={p.pathD} className="unplaced-piece-path" />
                  {showMicroUnplaced && p.isMicro && (
                    <circle
                      cx={p.mainCentroid.x}
                      cy={p.mainCentroid.y}
                      r={microRadiusUnplaced}
                      className="unplaced-micro-dot"
                    />
                  )}
                </g>
              );
            })}
          </g>

          {/* Layer 5: Hint Flashing Target (triggered by top-right '?' button) */}
          {hintPiece && (
            <g pointerEvents="none" className="hint-target-layer" filter="url(#hint-glow)">
              <path d={hintPiece.pathD} className="hint-target-path" />
              <circle
                cx={hintPiece.mainCentroid.x}
                cy={hintPiece.mainCentroid.y}
                r={beaconBaseR}
                className="hint-beacon-ring hint-beacon-ring-1"
              />
              <circle
                cx={hintPiece.mainCentroid.x}
                cy={hintPiece.mainCentroid.y}
                r={beaconBaseR * 1.65}
                className="hint-beacon-ring hint-beacon-ring-2"
              />
              <circle
                cx={hintPiece.mainCentroid.x}
                cy={hintPiece.mainCentroid.y}
                r={Math.max(3, 5.5 / viewport.scale)}
                className="hint-beacon-core"
              />
            </g>
          )}

          {/* Layer 6: Active Selected / Dragged Unplaced Piece on top */}
          {isSelectedUnplaced && selectedPiece && selectedState && (
            <g
              ref={activePieceGroupRef}
              transform={`translate(${selectedState.dx}, ${selectedState.dy})`}
              className={`active-piece-group ${draggingPieceId === selectedPiece.id ? 'is-dragging' : ''} ${isNearSnap ? 'is-near-snap' : ''} ${pulsePieceId === selectedPiece.id ? 'is-locating' : ''}`}
              filter="url(#selected-shadow)"
              onPointerDown={(e) => handlePiecePointerDown(selectedPiece, e)}
              onPointerEnter={(e) => handleHoverPiece(selectedPiece, false, e)}
              onPointerMove={(e) => handleHoverPiece(selectedPiece, false, e)}
              onPointerLeave={() => handleHoverPiece(null, false)}
            >
              <path d={selectedPiece.pathD} className="active-piece-path" />
              {showMicroUnplaced && selectedPiece.isMicro && (
                <circle
                  cx={selectedPiece.mainCentroid.x}
                  cy={selectedPiece.mainCentroid.y}
                  r={microRadiusUnplaced * 1.35}
                  className="active-micro-dot"
                />
              )}
              {pulsePieceId === selectedPiece.id && (
                <circle
                  cx={selectedPiece.mainCentroid.x}
                  cy={selectedPiece.mainCentroid.y}
                  r={beaconBaseR * 1.1}
                  className="locate-pulse-ring"
                  pointerEvents="none"
                />
              )}
            </g>
          )}
        </g>
      </svg>

      {/* Hover Tooltip (placed pieces always show; unplaced pieces respect showHoverTooltip) */}
      {hoverInfo && (hoverInfo.placed || showHoverTooltip) && (
        <div
          className="map-hover-tooltip"
          style={{
            left: Math.min(containerSize.width - 180, hoverInfo.x + 14),
            top: Math.max(12, hoverInfo.y - 36),
          }}
        >
          <span className={`tooltip-dot ${hoverInfo.placed ? 'is-placed' : 'is-unplaced'}`} />
          <span className="tooltip-zh">{hoverInfo.piece.nameZh}</span>
          <span className="tooltip-en">{hoverInfo.piece.nameEn}</span>
        </div>
      )}
    </div>
  );
};
