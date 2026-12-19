import type { Color } from '@deck.gl/core';
import { ControlValue } from './layer-control-change';
import { LayerType } from './layer-type';

/** The hovered segment: one bright color on every basemap, and the same for every layer. */
const HIGHLIGHT: Color = [255, 255, 255, 190];

/**
 * The values each layer is drawn with until the user changes them.
 * The layer factory starts from these, and the visualization controls show them, so what the sliders say is what is drawn.
 */
export const LAYER_DEFAULTS: Readonly<Record<LayerType, Readonly<Record<string, ControlValue>>>> = {
  [LayerType.Arc]: { widthUnits: 'pixels', widthScale: 2, widthMinPixels: 0, opacity: 1, highlightColor: HIGHLIGHT },
  [LayerType.Line]: { widthUnits: 'pixels', widthScale: 2, widthMinPixels: 0, opacity: 1, highlightColor: HIGHLIGHT },
  [LayerType.Scatterplot]: {
    radiusUnits: 'meters',
    getRadius: 4,
    radiusMinPixels: 1,
    opacity: 0.8,
    getFillColor: [6, 182, 212],
    highlightColor: HIGHLIGHT,
  },
  [LayerType.Heatmap]: { aggregation: 'SUM', radiusPixels: 30, intensity: 1, threshold: 0.3 },
  [LayerType.ScreenGrid]: { aggregation: 'SUM', cellSizePixels: 20, opacity: 0.8 },
};
