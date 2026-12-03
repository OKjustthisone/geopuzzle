import { geoGraticule10, geoMercator, geoPath } from 'd3-geo';
import type { Feature, FeatureCollection, Geometry, MultiPolygon, Polygon } from 'geojson';
import countries from 'i18n-iso-countries';
import zhLocale from 'i18n-iso-countries/langs/zh.json';
import { feature as topoFeature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import worldAtlas50m from 'world-atlas/countries-50m.json';
import type {
  BoundingBox,
  PieceRuntimeState,
  Point2D,
  PuzzlePieceData,
  WorldMapDataset,
} from '../types/puzzle';

countries.registerLocale(zhLocale);

export const MAP_WIDTH = 1200;
export const MAP_HEIGHT = 850;

/** Curated Chinese name overrides for territories missing ISO numeric IDs or preferring standard Chinese names. */
const CUSTOM_ZH_BY_EN: Record<string, string> = {
  Somaliland: '索马里兰',
  Kosovo: '科索沃',
  'N. Cyprus': '北塞浦路斯',
  'Indian Ocean Ter.': '澳属印度洋领地',
  'Siachen Glacier': '锡亚琴冰川',
  'Ashmore and Cartier Is.': '阿什莫尔和卡捷岛',
  'W. Sahara': '西撒哈拉',
  Taiwan: '中国台湾',
  'Hong Kong': '中国香港',
  Macao: '中国澳门',
  'Falkland Is.': '福克兰群岛',
  'S. Geo. and the Is.': '南乔治亚和南桑威奇群岛',
  'Saint Helena': '圣赫勒拿',
  'Br. Indian Ocean Ter.': '英属印度洋领地',
  'Fr. S. Antarctic Lands': '法属南部领地',
  'U.S. Virgin Is.': '美属维尔京群岛',
  'British Virgin Is.': '英属维尔京群岛',
  'N. Mariana Is.': '北马里亚纳群岛',
  'Central African Rep.': '中非',
  'Dem. Rep. Congo': '刚果（金）',
  Congo: '刚果（布）',
  'S. Sudan': '南苏丹',
  'Eq. Guinea': '赤道几内亚',
  'Bosnia and Herz.': '波黑',
  'Dominican Rep.': '多米尼加',
  'Solomon Is.': '所罗门群岛',
  'Marshall Is.': '马绍尔群岛',
  'Cayman Is.': '开曼群岛',
  'Cook Is.': '库克群岛',
  'Faroe Is.': '法罗群岛',
  'Heard I. and McDonald Is.': '赫德岛和麦克唐纳群岛',
  'Pitcairn Is.': '皮特凯恩群岛',
  'Turks and Caicos Is.': '特克斯和凯科斯群岛',
  'Wallis and Futuna Is.': '瓦利斯和富图纳群岛',
  'St. Vin. and Gren.': '圣文森特和格林纳丁斯',
  'St. Kitts and Nevis': '圣基茨和尼维斯',
  'Antigua and Barb.': '安提瓜和巴布达',
  'São Tomé and Principe': '圣多美和普林西比',
  'United States of America': '美国',
};

function makeBoundingBox(raw: [[number, number], [number, number]]): BoundingBox {
  const minX = Number.isFinite(raw[0][0]) ? raw[0][0] : 0;
  const minY = Number.isFinite(raw[0][1]) ? raw[0][1] : 0;
  const maxX = Number.isFinite(raw[1][0]) ? raw[1][0] : minX;
  const maxY = Number.isFinite(raw[1][1]) ? raw[1][1] : minY;
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(0, maxX - minX),
    height: Math.max(0, maxY - minY),
  };
}

function getLargestSubPolygonMetrics(
  feat: Feature<Geometry>,
  pathGen: ReturnType<typeof geoPath>,
): { centroid: Point2D; bounds: BoundingBox } {
  const geom = feat.geometry;
  if (geom.type === 'MultiPolygon') {
    let bestArea = -1;
    let bestPoly: Polygon | null = null;
    for (const coords of (geom as MultiPolygon).coordinates) {
      const poly: Polygon = { type: 'Polygon', coordinates: coords };
      const a = pathGen.area(poly);
      if (Number.isFinite(a) && a > bestArea) {
        bestArea = a;
        bestPoly = poly;
      }
    }
    if (bestPoly) {
      const c = pathGen.centroid(bestPoly);
      const b = makeBoundingBox(pathGen.bounds(bestPoly));
      if (Number.isFinite(c[0]) && Number.isFinite(c[1])) {
        return { centroid: { x: c[0], y: c[1] }, bounds: b };
      }
      return {
        centroid: { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 },
        bounds: b,
      };
    }
  }

  const c = pathGen.centroid(feat);
  const b = makeBoundingBox(pathGen.bounds(feat));
  if (Number.isFinite(c[0]) && Number.isFinite(c[1])) {
    return { centroid: { x: c[0], y: c[1] }, bounds: b };
  }
  return {
    centroid: { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 },
    bounds: b,
  };
}

let cachedDataset: WorldMapDataset | null = null;

export function getWorldMapDataset(): WorldMapDataset {
  if (cachedDataset) return cachedDataset;

  const projection = geoMercator()
    .scale(180)
    .translate([MAP_WIDTH / 2, 520])
    .clipExtent([
      [4, 4],
      [MAP_WIDTH - 4, MAP_HEIGHT - 4],
    ]);

  const pathGen = geoPath(projection);

  const topology = worldAtlas50m as unknown as Topology<{
    countries: GeometryCollection<{ name?: string }>;
  }>;
  const fc = topoFeature(
    topology,
    topology.objects.countries,
  ) as unknown as FeatureCollection<Geometry, { name?: string }>;

  const usedIds = new Set<string>();
  const pieces: PuzzlePieceData[] = [];

  for (let i = 0; i < fc.features.length; i++) {
    const feat = fc.features[i];
    const pathD = pathGen(feat);
    if (!pathD) continue;

    const rawEn = (feat.properties?.name ?? `Region ${i + 1}`).trim();
    const rawIso = feat.id != null ? String(feat.id).padStart(3, '0') : undefined;

    // Resolve unique stable ID (handles duplicate ISO 036 and missing ISO codes)
    let id = rawIso ? `iso-${rawIso}` : `custom-${rawEn.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    if (usedIds.has(id)) {
      id = `${id}-${rawEn.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    }
    usedIds.add(id);

    const isoZh = rawIso ? countries.getName(rawIso, 'zh') : undefined;
    const nameZh = CUSTOM_ZH_BY_EN[rawEn] ?? isoZh ?? rawEn;

    const area = Math.max(0.0001, pathGen.area(feat));
    const bounds = makeBoundingBox(pathGen.bounds(feat));
    const { centroid: mainCentroid, bounds: mainBounds } = getLargestSubPolygonMetrics(
      feat,
      pathGen,
    );

    const mainDiag = Math.hypot(mainBounds.width, mainBounds.height);
    const isMicro = mainDiag < 14 || area < 24;

    pieces.push({
      id,
      isoCode: rawIso,
      nameZh,
      nameEn: rawEn,
      pathD,
      area,
      mainCentroid,
      mainBounds,
      bounds,
      isMicro,
    });
  }

  // Sort by projected area DESCENDING so smaller pieces render ABOVE larger pieces
  // and can never get buried under Russia, Canada, China, Antarctica, etc.
  pieces.sort((a, b) => b.area - a.area);

  const graticulePathD = pathGen(geoGraticule10()) ?? '';
  const equatorLine: Feature = {
    type: 'Feature',
    properties: {},
    geometry: {
      type: 'LineString',
      coordinates: [
        [-179.9, 0],
        [0, 0],
        [179.9, 0],
      ],
    },
  };
  const equatorPathD = pathGen(equatorLine) ?? '';

  cachedDataset = {
    width: MAP_WIDTH,
    height: MAP_HEIGHT,
    graticulePathD,
    equatorPathD,
    pieces,
  };

  return cachedDataset;
}

/** Deterministic PRNG (Mulberry32) so reshuffles are clean and reproducible per seed. */
function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Compute initial scattered offsets for all pieces so:
 * 1. Every piece is clearly displaced away from its true Mercator target (>= 70 map units).
 * 2. Pieces remain cleanly inside the Mercator ocean board (no awkward overflow past edges).
 * 3. Pieces spread evenly across the map canvas to minimize crowding over Europe/Africa.
 */
export function createScatteredState(
  pieces: PuzzlePieceData[],
  seed = Date.now(),
  preservePlaced?: Record<string, PieceRuntimeState>,
): Record<string, PieceRuntimeState> {
  const rng = createRng(seed);
  const result: Record<string, PieceRuntimeState> = {};

  const pad = 24;

  for (let i = 0; i < pieces.length; i++) {
    const piece = pieces[i];
    const existing = preservePlaced?.[piece.id];
    if (existing?.placed) {
      result[piece.id] = { ...existing, dx: 0, dy: 0, placed: true };
      continue;
    }

    // Use full bounds when the piece does not span the antimeridian; otherwise use mainBounds
    const spansAntimeridian = piece.bounds.width > MAP_WIDTH * 0.78;
    const refBounds = spansAntimeridian ? piece.mainBounds : piece.bounds;

    // Allowed offset range keeping the piece inside [pad, MAP_WIDTH - pad] x [pad, MAP_HEIGHT - pad]
    let minDx = pad - refBounds.minX;
    let maxDx = MAP_WIDTH - pad - refBounds.maxX;
    let minDy = pad - refBounds.minY;
    let maxDy = MAP_HEIGHT - pad - refBounds.maxY;

    // Also guard outer islands (e.g. Alaska, Chukotka) of antimeridian-spanning nations during initial scatter
    if (spansAntimeridian) {
      if (piece.bounds.minX < 80) minDx = Math.max(minDx, -18);
      if (piece.bounds.maxX > MAP_WIDTH - 80) maxDx = Math.min(maxDx, 18);
    }

    if (minDx > maxDx) {
      const mid = (minDx + maxDx) / 2;
      minDx = mid - 30;
      maxDx = mid + 30;
    }
    if (minDy > maxDy) {
      const mid = (minDy + maxDy) / 2;
      minDy = mid - 30;
      maxDy = mid + 30;
    }

    const isHuge = piece.area > 25000;
    const minDist = isHuge ? 68 : 95;
    const maxDist = isHuge ? 190 : 380;

    let bestDx = 0;
    let bestDy = 0;
    let bestScore = -1;

    for (let attempt = 0; attempt < 28; attempt++) {
      let candDx: number;
      let candDy: number;

      if (!isHuge && attempt < 16) {
        // Stratified global spread across the full ocean board so Europe/Africa aren't overcrowded
        const targetCx = 48 + rng() * (MAP_WIDTH - 96);
        const targetCy = 48 + rng() * (MAP_HEIGHT - 96);
        candDx = targetCx - piece.mainCentroid.x;
        candDy = targetCy - piece.mainCentroid.y;
      } else {
        const angle = rng() * Math.PI * 2;
        const dist = minDist + rng() * (maxDist - minDist);
        candDx = Math.cos(angle) * dist;
        candDy = Math.sin(angle) * dist;
      }

      // Clamp strictly within allowed board bounds
      candDx = Math.min(maxDx, Math.max(minDx, candDx));
      candDy = Math.min(maxDy, Math.max(minDy, candDy));

      const dist = Math.hypot(candDx, candDy);
      if (dist >= minDist) {
        // Prefer candidates within a pleasing distance band (not right next to origin)
        const score = dist <= maxDist ? 1000 - Math.abs(dist - (minDist + maxDist) * 0.45) : 500;
        if (score > bestScore) {
          bestScore = score;
          bestDx = candDx;
          bestDy = candDy;
        }
        if (attempt >= 10 && bestScore > 700) break;
      } else if (dist > bestScore) {
        bestScore = dist;
        bestDx = candDx;
        bestDy = candDy;
      }
    }

    // Final safety guarantee: never start inside snap tolerance
    if (Math.hypot(bestDx, bestDy) < 62) {
      const pushX = Math.abs(minDx) > Math.abs(maxDx) ? minDx : maxDx;
      const pushY = Math.abs(minDy) > Math.abs(maxDy) ? minDy : maxDy;
      bestDx = Math.abs(pushX) >= Math.abs(pushY) ? Math.sign(pushX || 1) * Math.min(Math.abs(pushX), 95) : bestDx;
      bestDy = Math.abs(pushY) > Math.abs(pushX) ? Math.sign(pushY || -1) * Math.min(Math.abs(pushY), 95) : bestDy;
    }

    result[piece.id] = {
      id: piece.id,
      dx: Math.round(bestDx * 10) / 10,
      dy: Math.round(bestDy * 10) / 10,
      placed: false,
    };
  }

  return result;
}
