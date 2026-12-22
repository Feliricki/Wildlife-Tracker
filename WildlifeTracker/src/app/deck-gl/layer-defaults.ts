import type { Color } from '@deck.gl/core';
import { Contour, ControlValue } from './layer-control-change';
import { LayerType } from './layer-type';

/** The hovered segment: one bright color on every basemap, and the same for every layer. */
const HIGHLIGHT: Color = [255, 255, 255, 190];

/** How many events a cell needs before a line is drawn around it, from a few lines to many. */
export const CONTOUR_PRESETS: Readonly<Record<'sparse' | 'medium' | 'dense', readonly Contour[]>> = {
  sparse: [
    { threshold: 5, color: [254, 217, 118], strokeWidth: 2 },
    { threshold: 50, color: [240, 59, 32], strokeWidth: 2 },
  ],
  medium: [
    { threshold: 1, color: [254, 217, 118], strokeWidth: 1 },
    { threshold: 10, color: [253, 141, 60], strokeWidth: 2 },
    { threshold: 50, color: [240, 59, 32], strokeWidth: 3 },
  ],
  dense: [
    { threshold: 1, color: [255, 255, 178], strokeWidth: 1 },
    { threshold: 5, color: [254, 217, 118], strokeWidth: 1 },
    { threshold: 20, color: [254, 178, 76], strokeWidth: 2 },
    { threshold: 100, color: [253, 141, 60], strokeWidth: 2 },
    { threshold: 400, color: [189, 0, 38], strokeWidth: 3 },
  ],
};

/** Line colors that stay apart for every common kind of color blindness (Okabe-Ito), from few events to many. Width grows alongside. */
const SAFE_LINE_COLORS: readonly Color[] = [[86, 180, 233], [240, 228, 66], [230, 159, 0], [204, 121, 167], [255, 255, 255]];

/** A contour preset with the lines recolored so they can be told apart without telling red from green. */
function colorBlindSafe(preset: readonly Contour[]): readonly Contour[] {
  return preset.map((line, i) => ({ ...line, color: SAFE_LINE_COLORS[Math.min(i, SAFE_LINE_COLORS.length - 1)] }));
}

export const CONTOUR_PRESETS_SAFE = {
  sparse: colorBlindSafe(CONTOUR_PRESETS.sparse),
  medium: colorBlindSafe(CONTOUR_PRESETS.medium),
  dense: colorBlindSafe(CONTOUR_PRESETS.dense),
} as const;

/**
 * The values each layer is drawn with until the user changes them.
 * The layer factory starts from these, and the visualization controls show them, so what the sliders say is what is drawn.
 */
export const LAYER_DEFAULTS: Readonly<Record<LayerType, Readonly<Record<string, ControlValue>>>> = {
  // deck.gl draws every arc with 50 segments by default. These join consecutive fixes, so a handful is plenty.
  [LayerType.Arc]: { numSegments: 8, widthUnits: 'pixels', widthScale: 2, widthMinPixels: 0, opacity: 1, highlightColor: HIGHLIGHT },
  [LayerType.Line]: { widthUnits: 'pixels', widthScale: 2, widthMinPixels: 0, opacity: 1, highlightColor: HIGHLIGHT },
  [LayerType.Path]: { widthUnits: 'pixels', widthScale: 2, widthMinPixels: 0, opacity: 1, widthMaxPixels: 16, jointRounded: false, capRounded: false, highlightColor: HIGHLIGHT },
  [LayerType.Trips]: { widthUnits: 'pixels', widthScale: 3, widthMinPixels: 0, opacity: 1, jointRounded: true, capRounded: true, fadeTrail: true },
  [LayerType.Scatterplot]: {
    radiusUnits: 'meters',
    getRadius: 4,
    radiusMinPixels: 1,
    // Dots that bunch up overlap, and every overlap is paid for per pixel, so a dot never grows past this.
    radiusMaxPixels: 6,
    opacity: 0.8,
    highlightColor: HIGHLIGHT,
  },
  [LayerType.Heatmap]: { aggregation: 'SUM', radiusPixels: 30, intensity: 1, threshold: 0.3 },
  [LayerType.Contour]: { aggregation: 'SUM', cellSize: 5000, contours: CONTOUR_PRESETS.medium },
  // Columns standing on hexagonal bins: how tall and how colored depends on how many events fall in each. They are 3D, so the map tilts when it is chosen.
  [LayerType.Hexagon]: { radius: 5000, coverage: 0.9, extruded: true, elevationScale: 1, colorAggregation: 'SUM', elevationAggregation: 'SUM', opacity: 0.85 },
  [LayerType.ScreenGrid]: { aggregation: 'SUM', cellSizePixels: 20, opacity: 0.8 },
};
