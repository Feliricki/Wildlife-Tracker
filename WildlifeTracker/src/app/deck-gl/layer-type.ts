/** The deck.gl layers the app can render, and the group of controls each one uses. */
export type LayerCategory = 'path' | 'point' | 'aggregation';

export enum LayerType {
  Arc = 'ArcLayer',
  Line = 'LineLayer',
  Path = 'PathLayer',
  Scatterplot = 'ScatterplotLayer',
  ScreenGrid = 'ScreenGridLayer',
  Heatmap = 'HeatmapLayer',
  Contour = 'ContourLayer',
  Hexagon = 'HexagonLayer',
  Trips = 'TripsLayer',
}

interface LayerInfo {
  label: string;
  category: LayerCategory;
}

/** Single place to add a layer: its menu label and which control group it belongs to. */
export const LAYER_INFO: Readonly<Record<LayerType, LayerInfo>> = {
  [LayerType.Arc]: { label: 'Arc Layer', category: 'path' },
  [LayerType.Line]: { label: 'Line Layer', category: 'path' },
  [LayerType.Path]: { label: 'Path Layer', category: 'path' },
  [LayerType.Scatterplot]: { label: 'Scatterplot Layer', category: 'point' },
  [LayerType.ScreenGrid]: { label: 'Screen Grid Layer', category: 'aggregation' },
  [LayerType.Heatmap]: { label: 'Heatmap Layer', category: 'aggregation' },
  [LayerType.Contour]: { label: 'Contour Layer', category: 'aggregation' },
  [LayerType.Hexagon]: { label: 'Hexagon Layer (3D)', category: 'aggregation' },
  [LayerType.Trips]: { label: 'Trips (playback)', category: 'path' },
};

export const LAYER_TYPES = Object.keys(LAYER_INFO) as LayerType[];

export function layerCategory(layer: LayerType): LayerCategory {
  return LAYER_INFO[layer].category;
}

/** Aggregation layers are drawn from one merged list of points; the others get one layer per chunk. */
export function isAggregationLayer(layer: LayerType): boolean {
  return layerCategory(layer) === 'aggregation';
}
