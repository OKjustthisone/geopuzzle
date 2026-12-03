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
  graticulePathD: string;
  equatorPathD: string;
  pieces: PuzzlePieceData[];
}

export type FilterMode = 'all' | 'unplaced' | 'placed';
