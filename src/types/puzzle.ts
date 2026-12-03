export interface Point2D {
  x: number;
  y: number;
}

export interface BoundingBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

export interface GeoTick {
  value: number;
  coord: number;
  label: string;
  isPrimary?: boolean;
}

export interface WorldGeoGrid {
  graticulePathD: string;
  equatorPathD: string;
  primeMeridianPathD: string;
  tropicCancerPathD: string;
  tropicCapricornPathD: string;
  arcticCirclePathD: string;
  antarcticCirclePathD: string;
  tropicCancerY: number;
  tropicCapricornY: number;
  arcticCircleY: number;
  equatorY: number;
  lonTicks: GeoTick[];
  latTicks: GeoTick[];
}

export interface PuzzlePieceData {
  id: string;
  isoCode?: string;
  nameZh: string;
  nameEn: string;
  pathD: string;
  /** Projected area in base map square units (used for z-ordering small pieces above large ones). */
  area: number;
  /** Centroid of the largest projected sub-polygon (avoids antimeridian ocean midpoints). */
  mainCentroid: Point2D;
  /** Bounding box of the largest projected sub-polygon. */
  mainBounds: BoundingBox;
  /** Full bounding box of the whole projected feature. */
  bounds: BoundingBox;
  /** True for micro-states and tiny islands that need an interactive marker at low zoom. */
  isMicro: boolean;
}

export interface PieceRuntimeState {
  id: string;
  /** Current displacement from true Mercator position. (0, 0) means exact target position. */
  dx: number;
  dy: number;
  placed: boolean;
  placedAt?: number;
}

export interface ViewportTransform {
  x: number;
  y: number;
  scale: number;
}

export interface WorldMapDataset {
  width: number;
  height: number;
  geoGrid: WorldGeoGrid;
  pieces: PuzzlePieceData[];
  /** Convert Mercator base SVG coordinate (x, y) back to geographic latitude/longitude. */
  invertPoint: (x: number, y: number) => { lat: number; lon: number } | null;
}

export type FilterMode = 'all' | 'unplaced' | 'placed';

/** Extensible puzzle mode types for current & future gameplays. */
export type PuzzleModeType = 'world-map' | 'region-puzzle' | 'capital-quiz';

export interface PuzzleModeMeta {
  type: PuzzleModeType;
  label: string;
  shortLabel: string;
  accent: 'blue' | 'emerald' | 'violet';
}

export const PUZZLE_MODES: Record<PuzzleModeType, PuzzleModeMeta> = {
  'world-map': {
    type: 'world-map',
    label: '世界地图拼图',
    shortLabel: '世界地图',
    accent: 'blue',
  },
  'region-puzzle': {
    type: 'region-puzzle',
    label: '区域地理拼图',
    shortLabel: '地理拼图',
    accent: 'emerald',
  },
  'capital-quiz': {
    type: 'capital-quiz',
    label: '首都解谜',
    shortLabel: '首都解谜',
    accent: 'violet',
  },
};

export interface GameHistoryRecord {
  id: string;
  modeType: PuzzleModeType;
  modeLabel: string;
  /** YYYY-MM-DD */
  date: string;
  /** HH:mm:ss */
  time: string;
  completedAt: number;
  /** Duration in seconds */
  durationSeconds: number;
  placedCount: number;
  totalCount: number;
  hintsUsed: number;
  completed: boolean;
}
