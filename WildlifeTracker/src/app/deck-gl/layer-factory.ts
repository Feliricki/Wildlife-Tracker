import { ArcLayer, LineLayer, ScatterplotLayer } from '@deck.gl/layers';
import { HeatmapLayer, ScreenGridLayer } from '@deck.gl/aggregation-layers';
import type { Layer } from '@deck.gl/core';
import { colorsFor } from './individual-colors';
import { LayerType, isAggregationLayer, layerCategory } from './layer-type';
import type { LayerOverrides } from './layer-control-change';
import type { EventPoint, TrackLines } from './track-types';

type RowRange = { startRow: number; endRow: number };

interface LayerInput {
  chunks: TrackLines[];
  points: EventPoint[];
  lastAddedRows?: RowRange;
}

/** Layer ids are `<type>-<chunk index>`; the tooltip reads them back. */
function layerId(type: LayerType, index: number): string {
  return `${type}-${index}`;
}

export function parseLayerId(id: string): { type: string; index: number } {
  const separator = id.lastIndexOf('-');
  return { type: id.slice(0, separator), index: Number(id.slice(separator + 1)) };
}

export function createLayers(type: LayerType, input: LayerInput, overrides: LayerOverrides): Layer[] {
  const userOptions = overrides[layerCategory(type)];

  if (isAggregationLayer(type)) {
    return [createAggregationLayer(type, input.points, input.lastAddedRows, userOptions)];
  }
  return input.chunks.map((chunk, index) => createTrackLayer(type, chunk, index, userOptions));
}

function createTrackLayer(type: LayerType, lines: TrackLines, index: number, userOptions: object): Layer {
  const id = layerId(type, index);
  switch (type) {
    case LayerType.Arc: {
      const [sourceColor, targetColor] = colorsFor(lines.individualLocalIdentifier);
      return new ArcLayer({
        id,
        data: segmentEndpoints(lines),
        getSourceColor: sourceColor,
        getTargetColor: targetColor,
        colorFormat: 'RGBA',
        autoHighlight: true,
        pickable: true,
        ...userOptions,
      });
    }
    case LayerType.Line: {
      const [color] = colorsFor(lines.individualLocalIdentifier);
      return new LineLayer({
        id,
        data: segmentEndpoints(lines),
        getColor: color,
        colorFormat: 'RGBA',
        autoHighlight: true,
        pickable: true,
        ...userOptions,
      });
    }
    case LayerType.Scatterplot:
      return new ScatterplotLayer({
        id,
        data: {
          length: lines.length,
          attributes: { getPosition: interleaved(lines, 0) },
        },
        radiusScale: 30,
        getRadius: 4,
        opacity: 0.8,
        radiusMinPixels: 1.0,
        getFillColor: [255, 0, 30],
        autoHighlight: true,
        pickable: true,
        ...userOptions,
      });
    default:
      throw new Error(`${type} is not a per-track layer`);
  }
}

function createAggregationLayer(type: LayerType, data: EventPoint[], rows: RowRange | undefined, userOptions: object): Layer {
  const id = layerId(type, 0);
  const dataDiff = rows === undefined ? undefined : () => [rows];

  switch (type) {
    case LayerType.Heatmap:
      return new HeatmapLayer<EventPoint>({
        id,
        data,
        getPosition: point => point.location,
        pickable: false,
        aggregation: 'SUM',
        radiusPixels: 30,
        intensity: 1,
        threshold: 0.3,
        getWeight: 1,
        _dataDiff: dataDiff,
        ...userOptions,
      });
    case LayerType.ScreenGrid:
      return new ScreenGridLayer<EventPoint>({
        id,
        data,
        getPosition: point => point.location,
        pickable: true,
        cellSizePixels: 20,
        opacity: 0.8,
        _dataDiff: dataDiff,
        ...userOptions,
      });
    default:
      throw new Error(`${type} is not an aggregation layer`);
  }
}

const FLOAT32_BYTES = 4;

/**
 * Each segment is two consecutive vertices in one flat position buffer, so the same buffer serves as both
 * the source and the target position, read with a stride of one segment and offset by one vertex.
 */
function segmentEndpoints(lines: TrackLines) {
  return {
    length: lines.length,
    attributes: {
      getSourcePosition: interleaved(lines, 0),
      getTargetPosition: interleaved(lines, 1),
    },
  };
}

function interleaved(lines: TrackLines, vertex: 0 | 1) {
  const { size, value } = lines.positions;
  const segmentBytes = size * 2 * FLOAT32_BYTES;
  return { value, size, stride: segmentBytes, offset: vertex * (segmentBytes / 2) };
}
