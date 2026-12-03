import React, { memo } from 'react';
import type { WorldGeoGrid } from '../types/puzzle';

interface WorldMapGraticuleProps {
  width: number;
  height: number;
  geoGrid: WorldGeoGrid;
  /** Current map viewport zoom scale (used to keep axis labels crisp and legible). */
  scale: number;
}

/**
 * Reusable Mercator World Map Latitude & Longitude Graticule + Axis Labels.
 * Designed to be mounted inside any World Map SVG layer across all game modes
 * (World Map Puzzle, Region Puzzle, Capital Quiz, etc.).
 */
export const WorldMapGraticule: React.FC<WorldMapGraticuleProps> = memo(
  function WorldMapGraticule({ width, height, geoGrid, scale }) {
    // Keep axis label size comfortably readable across zoom levels
    const invScale = 1 / Math.max(0.75, Math.min(scale, 3.5));
    const fontSize = 10.5 * invScale;
    const tagFontSize = 9.5 * invScale;
    const tickLen = 5.5 * invScale;
    const topLabelY = -9 * invScale;
    const bottomLabelY = height + 15 * invScale;
    const leftLabelX = -8 * invScale;
    const rightLabelX = width + 8 * invScale;

    return (
      <g className="world-graticule-system" pointerEvents="none">
        {/* Regular 30° Longitude / 15° Latitude Graticule */}
        <path d={geoGrid.graticulePathD} className="graticule-lines" />

        {/* Tropics (23.5°N/S) & Polar Circles (66.5°N/S) */}
        <path d={geoGrid.tropicCancerPathD} className="tropic-line" />
        <path d={geoGrid.tropicCapricornPathD} className="tropic-line" />
        <path d={geoGrid.arcticCirclePathD} className="polar-circle-line" />
        <path d={geoGrid.antarcticCirclePathD} className="polar-circle-line" />

        {/* Prime Meridian (0° Lon) & Equator (0° Lat) */}
        <path d={geoGrid.primeMeridianPathD} className="prime-meridian-line" />
        <path d={geoGrid.equatorPathD} className="equator-line" />

        {/* Subtle inline cartographic captions along left edge inside board */}
        <text
          x={12}
          y={geoGrid.equatorY - 4 * invScale}
          fontSize={tagFontSize}
          className="geo-special-label geo-equator-label"
        >
          赤道 0°
        </text>
        {geoGrid.tropicCancerY > 24 && (
          <text
            x={12}
            y={geoGrid.tropicCancerY - 3.5 * invScale}
            fontSize={tagFontSize * 0.92}
            className="geo-special-label geo-tropic-label"
          >
            北回归线 23.5°N
          </text>
        )}
        {geoGrid.tropicCapricornY < height - 24 && (
          <text
            x={12}
            y={geoGrid.tropicCapricornY - 3.5 * invScale}
            fontSize={tagFontSize * 0.92}
            className="geo-special-label geo-tropic-label"
          >
            南回归线 23.5°S
          </text>
        )}
        {geoGrid.arcticCircleY > 24 && (
          <text
            x={12}
            y={geoGrid.arcticCircleY - 3.5 * invScale}
            fontSize={tagFontSize * 0.92}
            className="geo-special-label geo-polar-label"
          >
            北极圈 66.5°N
          </text>
        )}

        {/* Longitude Ticks & Labels (Top & Bottom edges of World Map) */}
        <g className="geo-lon-axis">
          {geoGrid.lonTicks.map((tick) => (
            <g key={`lon-${tick.value}`}>
              {/* Top tick & label */}
              <line
                x1={tick.coord}
                y1={0}
                x2={tick.coord}
                y2={-tickLen}
                className={`geo-axis-tick ${tick.isPrimary ? 'is-primary' : ''}`}
              />
              <text
                x={tick.coord}
                y={topLabelY}
                textAnchor="middle"
                fontSize={fontSize}
                className={`geo-axis-label ${tick.isPrimary ? 'is-primary' : ''}`}
              >
                {tick.label}
              </text>

              {/* Bottom tick & label */}
              <line
                x1={tick.coord}
                y1={height}
                x2={tick.coord}
                y2={height + tickLen}
                className={`geo-axis-tick ${tick.isPrimary ? 'is-primary' : ''}`}
              />
              <text
                x={tick.coord}
                y={bottomLabelY}
                textAnchor="middle"
                fontSize={fontSize}
                className={`geo-axis-label ${tick.isPrimary ? 'is-primary' : ''}`}
              >
                {tick.label}
              </text>
            </g>
          ))}
        </g>

        {/* Latitude Ticks & Labels (Left & Right edges of World Map) */}
        <g className="geo-lat-axis">
          {geoGrid.latTicks.map((tick) => (
            <g key={`lat-${tick.value}`}>
              {/* Left tick & label */}
              <line
                x1={0}
                y1={tick.coord}
                x2={-tickLen}
                y2={tick.coord}
                className={`geo-axis-tick ${tick.isPrimary ? 'is-primary' : ''}`}
              />
              <text
                x={leftLabelX}
                y={tick.coord}
                textAnchor="end"
                dominantBaseline="central"
                fontSize={fontSize}
                className={`geo-axis-label ${tick.isPrimary ? 'is-primary' : ''}`}
              >
                {tick.label}
              </text>

              {/* Right tick & label */}
              <line
                x1={width}
                y1={tick.coord}
                x2={width + tickLen}
                y2={tick.coord}
                className={`geo-axis-tick ${tick.isPrimary ? 'is-primary' : ''}`}
              />
              <text
                x={rightLabelX}
                y={tick.coord}
                textAnchor="start"
                dominantBaseline="central"
                fontSize={fontSize}
                className={`geo-axis-label ${tick.isPrimary ? 'is-primary' : ''}`}
              >
                {tick.label}
              </text>
            </g>
          ))}
        </g>
      </g>
    );
  },
);
