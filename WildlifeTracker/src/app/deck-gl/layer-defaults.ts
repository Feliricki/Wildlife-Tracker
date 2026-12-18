import { ControlValue } from './layer-control-change';
import { LayerType } from './layer-type';

/**
 * The values each layer is drawn with until the user changes them.
 * The layer factory starts from these, and the visualization controls show them, so what the sliders say is what is drawn.
 */
export const LAYER_DEFAULTS: Readonly<Record<LayerType, Readonly<Record<string, ControlValue>>>> = {
  [LayerType.Arc]: { widthUnits: 'pixels', widthScale: 1, widthMinPixels: 0, opacity: 1 },
  [LayerType.Line]: { widthUnits: 'pixels', widthScale: 1, widthMinPixels: 0, opacity: 1 },
  [LayerType.Scatterplot]: {
    radiusUnits: 'meters',
    getRadius: 4,
    radiusMinPixels: 1,
    opacity: 0.8,
    getFillColor: [255, 0, 30],
  },
  [LayerType.Heatmap]: { aggregation: 'SUM', radiusPixels: 30, intensity: 1, threshold: 0.3 },
  [LayerType.ScreenGrid]: { aggregation: 'SUM', cellSizePixels: 20, opacity: 0.8 },
};
