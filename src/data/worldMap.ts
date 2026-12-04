import { geoGraticule, geoMercator, geoPath } from 'd3-geo';
import type { Feature, FeatureCollection, Geometry, MultiPolygon, Polygon } from 'geojson';
import countries from 'i18n-iso-countries';
import zhLocale from 'i18n-iso-countries/langs/zh.json';
import { feature as topoFeature, merge as topoMerge } from 'topojson-client';
import type {
  GeometryCollection,
  MultiPolygon as TopoMultiPolygon,
  Polygon as TopoPolygon,
  Topology,
} from 'topojson-specification';
import worldAtlas50m from 'world-atlas/countries-50m.json';
import type {
  BoundingBox,
  GeoTick,
  PieceRuntimeState,
  Point2D,
  PuzzlePieceData,
  WorldGeoGrid,
  WorldMapDataset,
} from '../types/puzzle';

countries.registerLocale(zhLocale);

export const MAP_WIDTH = 1200;
export const MAP_HEIGHT = 850;
export const MAP_INSET = 4;
const MERCATOR_SCALE = 175;
const MERCATOR_TX = 590;
const MERCATOR_TY = 520;

/**
 * Exclude 51 tiny overseas dependent islands, uninhabited island groups, and ultra-micro island territories
 * so the world map retains a clean, well-balanced set of 190 countries & major regions.
 */
const EXCLUDED_SMALL_ISLANDS = new Set<string>([
  'S. Geo. and the Is.',
  'Heard I. and McDonald Is.',
  'Ashmore and Cartier Is.',
  'Fr. S. Antarctic Lands',
  'Br. Indian Ocean Ter.',
  'Indian Ocean Ter.',
  'Siachen Glacier',
  'Pitcairn Is.',
  'Norfolk Island',
  'Saint Helena',
  'Wallis and Futuna Is.',
  'American Samoa',
  'Cook Is.',
  'Niue',
  'Fr. Polynesia',
  'Guam',
  'N. Mariana Is.',
  'St. Pierre and Miquelon',
  'Bermuda',
  'Cayman Is.',
  'Turks and Caicos Is.',
  'British Virgin Is.',
  'U.S. Virgin Is.',
  'Anguilla',
  'Montserrat',
  'St-Barthélemy',
  'St-Martin',
  'Sint Maarten',
  'Aruba',
  'Curaçao',
  'Faeroe Is.',
  'Åland',
  'Isle of Man',
  'Jersey',
  'Guernsey',
  'Falkland Is.',
  'New Caledonia',
  'Puerto Rico',
  'Nauru',
  'Palau',
  'Marshall Is.',
  'Micronesia',
  'Kiribati',
  'Tonga',
  'St. Kitts and Nevis',
  'Antigua and Barb.',
  'Dominica',
  'Saint Lucia',
  'St. Vin. and Gren.',
  'Grenada',
  'São Tomé and Principe',
]);

/** ISO numeric IDs merged into China (Mainland China + Taiwan + Hong Kong + Macao). */
const CHINA_MERGED_ISOS = new Set<string>(['156', '158', '344', '446']);

/** Curated Chinese name overrides for regions missing ISO numeric IDs or preferring standard Chinese names. */
const CUSTOM_ZH_BY_EN: Record<string, string> = {
  Somaliland: '索马里兰',
  Kosovo: '科索沃',
  'N. Cyprus': '北塞浦路斯',
  'W. Sahara': '西撒哈拉',
  'Central African Rep.': '中非',
  'Dem. Rep. Congo': '刚果（金）',
  Congo: '刚果（布）',
  'S. Sudan': '南苏丹',
  'Eq. Guinea': '赤道几内亚',
  'Bosnia and Herz.': '波黑',
  'Dominican Rep.': '多米尼加',
  'Solomon Is.': '所罗门群岛',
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

export function createWorldMercatorProjection() {
  return geoMercator()
    .scale(MERCATOR_SCALE)
    .translate([MERCATOR_TX, MERCATOR_TY])
    .clipExtent([
      [MAP_INSET, MAP_INSET],
      [MAP_WIDTH - MAP_INSET, MAP_HEIGHT - MAP_INSET],
    ]);
}

/**
 * Unwrapped Mercator projection rotated by -100° and shifted back by +100° in pixels.
 * Aligns 1:1 with the standard projection across 19°E–180°E, while keeping Russia's
 * Chukotka Peninsula (180°E–169.6°W) seamlessly attached on the right instead of
 * splitting a tiny piece to the far-left edge of the map.
 */
function createRussiaUnifiedProjection() {
  const shift100Px = ((100 * Math.PI) / 180) * MERCATOR_SCALE;
  return geoMercator()
    .rotate([-100, 0])
    .scale(MERCATOR_SCALE)
    .translate([MERCATOR_TX + shift100Px, MERCATOR_TY])
    .clipExtent([
      [MAP_INSET, MAP_INSET],
      [MAP_WIDTH - MAP_INSET, MAP_HEIGHT - MAP_INSET],
    ]);
}

function makeParallelPath(lat: number, pathGen: ReturnType<typeof geoPath>): string {
  const coords: [number, number][] = [];
  for (let lon = -180; lon <= 180; lon += 5) {
    coords.push([Math.max(-179.95, Math.min(179.95, lon)), lat]);
  }
  const line: Feature = {
    type: 'Feature',
    properties: {},
    geometry: { type: 'LineString', coordinates: coords },
  };
  return pathGen(line) ?? '';
}

function makeMeridianPath(lon: number, pathGen: ReturnType<typeof geoPath>): string {
  const coords: [number, number][] = [];
  for (let lat = -82; lat <= 84; lat += 2) {
    coords.push([lon, lat]);
  }
  const line: Feature = {
    type: 'Feature',
    properties: {},
    geometry: { type: 'LineString', coordinates: coords },
  };
  return pathGen(line) ?? '';
}

function formatLonLabel(lon: number): string {
  if (lon === 0) return '0°';
  if (Math.abs(lon) === 180) return '180°';
  return lon > 0 ? `${lon}°E` : `${Math.abs(lon)}°W`;
}

function formatLatLabel(lat: number): string {
  if (lat === 0) return '0°';
  return lat > 0 ? `${lat}°N` : `${Math.abs(lat)}°S`;
}

export function formatLatLon(lat: number, lon: number): { latText: string; lonText: string } {
  const latDir = lat >= 0 ? 'N' : 'S';
  const lonDir = lon >= 0 ? 'E' : 'W';
  return {
    latText: `${Math.abs(lat).toFixed(1)}°${latDir}`,
    lonText: `${Math.abs(lon).toFixed(1)}°${lonDir}`,
  };
}

function buildWorldGeoGrid(
  projection: ReturnType<typeof geoMercator>,
  pathGen: ReturnType<typeof geoPath>,
): WorldGeoGrid {
  const graticuleGen = geoGraticule()
    .step([30, 15])
    .extent([
      [-180, -82],
      [180, 84],
    ]);

  const graticulePathD = pathGen(graticuleGen()) ?? '';
  const equatorPathD = makeParallelPath(0, pathGen);
  const primeMeridianPathD = makeMeridianPath(0, pathGen);
  const tropicCancerPathD = makeParallelPath(23.436, pathGen);
  const tropicCapricornPathD = makeParallelPath(-23.436, pathGen);
  const arcticCirclePathD = makeParallelPath(66.564, pathGen);
  const antarcticCirclePathD = makeParallelPath(-66.564, pathGen);

  const lonTicks: GeoTick[] = [];
  for (let lon = -150; lon <= 150; lon += 30) {
    const pt = projection([lon, 0]);
    if (pt && pt[0] >= 18 && pt[0] <= MAP_WIDTH - 18) {
      lonTicks.push({
        value: lon,
        coord: pt[0],
        label: formatLonLabel(lon),
        isPrimary: lon === 0,
      });
    }
  }

  const latTicks: GeoTick[] = [];
  for (const lat of [75, 60, 45, 30, 15, 0, -15, -30, -45, -60, -75]) {
    const pt = projection([0, lat]);
    if (pt && pt[1] >= 16 && pt[1] <= MAP_HEIGHT - 16) {
      latTicks.push({
        value: lat,
        coord: pt[1],
        label: formatLatLabel(lat),
        isPrimary: lat === 0,
      });
    }
  }

  const tropicCancerY = projection([0, 23.436])?.[1] ?? 0;
  const tropicCapricornY = projection([0, -23.436])?.[1] ?? 0;
  const arcticCircleY = projection([0, 66.564])?.[1] ?? 0;
  const equatorY = projection([0, 0])?.[1] ?? 0;

  return {
    graticulePathD,
    equatorPathD,
    primeMeridianPathD,
    tropicCancerPathD,
    tropicCapricornPathD,
    arcticCirclePathD,
    antarcticCirclePathD,
    tropicCancerY,
    tropicCapricornY,
    arcticCircleY,
    equatorY,
    lonTicks,
    latTicks,
  };
}

let cachedDataset: WorldMapDataset | null = null;

export function getWorldMapDataset(): WorldMapDataset {
  if (cachedDataset) return cachedDataset;

  const projection = createWorldMercatorProjection();
  const pathGen = geoPath(projection);
  const russiaPathGen = geoPath(createRussiaUnifiedProjection());

  const topology = worldAtlas50m as unknown as Topology<{
    countries: GeometryCollection<{ name?: string }>;
  }>;
  const fc = topoFeature(
    topology,
    topology.objects.countries,
  ) as unknown as FeatureCollection<Geometry, { name?: string }>;

  // Merge Mainland China, Taiwan, Hong Kong, and Macao into one unified China polygon
  const chinaTopoGeoms = topology.objects.countries.geometries.filter(
    (g): g is TopoPolygon<{ name?: string }> | TopoMultiPolygon<{ name?: string }> =>
      g.id != null &&
      CHINA_MERGED_ISOS.has(String(g.id).padStart(3, '0')) &&
      (g.type === 'Polygon' || g.type === 'MultiPolygon'),
  );
  const mergedChinaGeom =
    chinaTopoGeoms.length > 0 ? topoMerge(topology, chinaTopoGeoms) : null;

  const usedIds = new Set<string>();
  const pieces: PuzzlePieceData[] = [];

  for (let i = 0; i < fc.features.length; i++) {
    let feat = fc.features[i];
    const rawEn = (feat.properties?.name ?? `Region ${i + 1}`).trim();
    if (EXCLUDED_SMALL_ISLANDS.has(rawEn)) continue;

    const rawIso = feat.id != null ? String(feat.id).padStart(3, '0') : undefined;

    // Skip Taiwan, Hong Kong, Macao as standalone pieces (merged into China 156)
    if (rawIso && CHINA_MERGED_ISOS.has(rawIso) && rawIso !== '156') {
      continue;
    }

    if (rawIso === '156' && mergedChinaGeom) {
      feat = {
        ...feat,
        geometry: mergedChinaGeom,
      };
    }

    // Use unified eastern projection for Russia (ISO 643) so Chukotka stays attached on the right
    const activePathGen = rawIso === '643' ? russiaPathGen : pathGen;

    const pathD = activePathGen(feat);
    if (!pathD) continue;

    let id = rawIso ? `iso-${rawIso}` : `custom-${rawEn.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    if (usedIds.has(id)) {
      id = `${id}-${rawEn.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    }
    usedIds.add(id);

    const isoZh = rawIso ? countries.getName(rawIso, 'zh') : undefined;
    const nameZh = CUSTOM_ZH_BY_EN[rawEn] ?? isoZh ?? rawEn;

    const area = Math.max(0.0001, activePathGen.area(feat));
    const bounds = makeBoundingBox(activePathGen.bounds(feat));
    const { centroid: mainCentroid, bounds: mainBounds } = getLargestSubPolygonMetrics(
      feat,
      activePathGen,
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
  pieces.sort((a, b) => b.area - a.area);

  const geoGrid = buildWorldGeoGrid(projection, pathGen);

  const invertPoint = (x: number, y: number): { lat: number; lon: number } | null => {
    if (x < MAP_INSET || x > MAP_WIDTH - MAP_INSET || y < MAP_INSET || y > MAP_HEIGHT - MAP_INSET) {
      return null;
    }
    const inverted = projection.invert?.([x, y]);
    if (!inverted || !Number.isFinite(inverted[0]) || !Number.isFinite(inverted[1])) {
      return null;
    }
    const [rawLon, lat] = inverted;
    if (lat < -85 || lat > 85) return null;
    const lon = ((((rawLon + 180) % 360) + 360) % 360) - 180;
    return { lat, lon };
  };

  cachedDataset = {
    width: MAP_WIDTH,
    height: MAP_HEIGHT,
    geoGrid,
    pieces,
    invertPoint,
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

  const pad = 28;

  for (let i = 0; i < pieces.length; i++) {
    const piece = pieces[i];
    const existing = preservePlaced?.[piece.id];
    if (existing?.placed) {
      result[piece.id] = { ...existing, dx: 0, dy: 0, placed: true };
      continue;
    }

    const spansAntimeridian = piece.bounds.width > MAP_WIDTH * 0.78;
    const refBounds = spansAntimeridian ? piece.mainBounds : piece.bounds;

    let minDx = pad - refBounds.minX;
    let maxDx = MAP_WIDTH - pad - refBounds.maxX;
    let minDy = pad - refBounds.minY;
    let maxDy = MAP_HEIGHT - pad - refBounds.maxY;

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
        const targetCx = 52 + rng() * (MAP_WIDTH - 104);
        const targetCy = 52 + rng() * (MAP_HEIGHT - 104);
        candDx = targetCx - piece.mainCentroid.x;
        candDy = targetCy - piece.mainCentroid.y;
      } else {
        const angle = rng() * Math.PI * 2;
        const dist = minDist + rng() * (maxDist - minDist);
        candDx = Math.cos(angle) * dist;
        candDy = Math.sin(angle) * dist;
      }

      candDx = Math.min(maxDx, Math.max(minDx, candDx));
      candDy = Math.min(maxDy, Math.max(minDy, candDy));

      const dist = Math.hypot(candDx, candDy);
      if (dist >= minDist) {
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

    if (Math.hypot(bestDx, bestDy) < 62) {
      const pushX = Math.abs(minDx) > Math.abs(maxDx) ? minDx : maxDx;
      const pushY = Math.abs(minDy) > Math.abs(maxDy) ? minDy : maxDy;
      bestDx =
        Math.abs(pushX) >= Math.abs(pushY)
          ? Math.sign(pushX || 1) * Math.min(Math.abs(pushX), 95)
          : bestDx;
      bestDy =
        Math.abs(pushY) > Math.abs(pushX)
          ? Math.sign(pushY || -1) * Math.min(Math.abs(pushY), 95)
          : bestDy;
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
